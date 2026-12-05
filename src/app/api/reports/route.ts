import { NextResponse } from "next/server";
import { db } from "@/db";
import { sales, salesItems, products, categories, customers, suppliers } from "@/db/schema";
import { eq, and, gte, lte } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;
    const isOwner = auth.session.role === "owner";
    const { searchParams } = new URL(request.url);
    const range = searchParams.get("range") || "this-month"; // "today", "yesterday", "this-week", "this-month", "this-year", "custom"
    const startDateStr = searchParams.get("startDate");
    const endDateStr = searchParams.get("endDate");

    // Fetch baseline tables
    const allProducts = await db.select().from(products);
    const allCategories = await db.select().from(categories);
    const allCustomers = await db.select().from(customers);
    const allSuppliers = await db.select().from(suppliers);
    const allSales = await db.select().from(sales);
    const allSalesItems = await db.select().from(salesItems);

    // Calculate dates
    const now = new Date();
    let filterStart = new Date(now.getFullYear(), now.getMonth(), 1); // default this month start
    let filterEnd = new Date();

    if (range === "today") {
      filterStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      filterEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (range === "yesterday") {
      filterStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      filterEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59, 999);
    } else if (range === "this-week") {
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1); // adjust when day is sunday
      filterStart = new Date(now.setDate(diff));
      filterStart.setHours(0,0,0,0);
      filterEnd = new Date();
    } else if (range === "this-month") {
      filterStart = new Date(now.getFullYear(), now.getMonth(), 1);
      filterEnd = new Date();
    } else if (range === "this-year") {
      filterStart = new Date(now.getFullYear(), 0, 1);
      filterEnd = new Date();
    } else if (range === "custom" && startDateStr && endDateStr) {
      filterStart = new Date(startDateStr);
      filterEnd = new Date(endDateStr);
      filterEnd.setHours(23, 59, 59, 999);
    }

    // Filter sales based on selected range and Completed status
    const filteredSales = allSales.filter(s => {
      const sDate = new Date(s.saleDate);
      return sDate >= filterStart && sDate <= filterEnd;
    });

    // Completed only for main revenue calculations
    const activeSales = filteredSales.filter(s => s.status === "Completed");
    const voidedSales = filteredSales.filter(s => s.status === "Voided");

    // 1. Calculate Core Financial Metrics (including direct product-specific cost & sell totals)
    let totalRevenue = 0;
    let totalProfit = 0;
    let discountGiven = 0;
    let voidedRevenue = 0;

    activeSales.forEach(s => {
      totalRevenue += parseFloat(s.totalAmount);
      totalProfit += parseFloat(s.totalProfit);
      discountGiven += parseFloat(s.discountAmount);
    });

    voidedSales.forEach(s => {
      voidedRevenue += parseFloat(s.totalAmount);
    });

    // Calculate sum of raw line items sold
    let totalProductSellingPrice = 0;
    let totalProductCostPrice = 0;
    const periodSoldLines: Array<{ productName: string; quantity: number; sellingPrice: string; subtotal: string; date: string; receiptNumber: string }> = [];

    activeSales.forEach(s => {
      const sItems = allSalesItems.filter(si => si.saleId === s.id);
      sItems.forEach(item => {
        const qty = item.quantity;
        const sellPrice = parseFloat(item.sellingPrice);
        const costPrice = parseFloat(item.costPrice);
        
        totalProductSellingPrice += sellPrice * qty;
        totalProductCostPrice += costPrice * qty;

        periodSoldLines.push({
          productName: item.productName,
          quantity: qty,
          sellingPrice: item.sellingPrice,
          subtotal: item.subtotal,
          date: s.saleDate.toISOString(),
          receiptNumber: s.receiptNumber
        });
      });
    });

    // Net profit = what customers actually paid (after every discount) minus cost of goods sold.
    // This now equals the sum of each sale's profit shown in Sales History.
    totalProductSellingPrice = totalRevenue;
    const totalNetProfit = totalRevenue - totalProductCostPrice;

    const totalTransactions = activeSales.length;

    // 2. Stock Metrics
    const lowStockItems = allProducts.filter(p => p.quantity > 0 && p.quantity <= p.minStockLevel);
    const outOfStockItems = allProducts.filter(p => p.quantity <= 0);

    // 3. Product sales aggregation (quantity & revenue per product)
    const productSalesMap: Record<string, { name: string; sku: string; qty: number; revenue: number; cost: number; category: string }> = {};

    activeSales.forEach(s => {
      const sItems = allSalesItems.filter(si => si.saleId === s.id);
      sItems.forEach(item => {
        {
          // Lines with no registered product (typed at the till) are grouped by name
          const prodObj = item.productId ? allProducts.find(p => p.id === item.productId) : undefined;
          const categoryName = item.productId
            ? (prodObj?.categoryId ? (allCategories.find(c => c.id === prodObj.categoryId)?.name || "General") : "General")
            : "Other / One-off items";
          const key = item.productId ? String(item.productId) : `custom:${item.productName.toLowerCase()}`;

          if (!productSalesMap[key]) {
            productSalesMap[key] = {
              name: item.productName,
              sku: prodObj?.sku || "N/A",
              qty: 0,
              revenue: 0,
              cost: 0,
              category: categoryName
            };
          }
          const qty = item.quantity;
          productSalesMap[key].qty += qty;
          productSalesMap[key].revenue += parseFloat(item.subtotal);
          productSalesMap[key].cost += parseFloat(item.costPrice) * qty;
        }
      });
    });

    const aggregatedProducts = Object.values(productSalesMap);
    
    // Sort to find best / least sellers
    const bestSellers = [...aggregatedProducts].sort((a, b) => b.qty - a.qty).slice(0, 5);
    const leastSellers = [...aggregatedProducts].sort((a, b) => a.qty - b.qty).slice(0, 5);

    // 4. Category Sales Distribution
    const categorySalesBreakdown: Record<string, number> = {};
    allCategories.forEach(cat => {
      categorySalesBreakdown[cat.name] = 0;
    });
    categorySalesBreakdown["General"] = 0;

    aggregatedProducts.forEach(ap => {
      const cat = ap.category;
      categorySalesBreakdown[cat] = (categorySalesBreakdown[cat] || 0) + ap.revenue;
    });

    const categoryDistribution = Object.entries(categorySalesBreakdown).map(([name, value]) => ({
      name,
      value: Math.round(value),
    })).filter(item => item.value > 0);

    // 5. Cashier Performance
    const cashierPerformanceMap: Record<string, { totalAmount: number; txCount: number }> = {};
    activeSales.forEach(s => {
      const cashier = s.cashierName;
      if (!cashierPerformanceMap[cashier]) {
        cashierPerformanceMap[cashier] = { totalAmount: 0, txCount: 0 };
      }
      cashierPerformanceMap[cashier].totalAmount += parseFloat(s.totalAmount);
      cashierPerformanceMap[cashier].txCount += 1;
    });

    const cashierPerformance = Object.entries(cashierPerformanceMap).map(([name, data]) => ({
      name,
      sales: Math.round(data.totalAmount),
      transactions: data.txCount,
    })).sort((a, b) => b.sales - a.sales);

    // 6. Payment Method Distribution
    const paymentDistribution: Record<string, number> = {
      "Cash": 0,
      "MTN Mobile Money": 0,
      "Orange Money": 0,
      "Credit (Pay Later)": 0,
    };
    activeSales.forEach(s => {
      const method = s.paymentMethod;
      if (method === "Split Payments" && s.paymentDetails) {
        try {
          const d = JSON.parse(s.paymentDetails);
          if (d && (d.cash !== undefined || d.mtn !== undefined || d.orange !== undefined)) {
            paymentDistribution["Cash"] += parseFloat(d.cash || 0) || 0;
            paymentDistribution["MTN Mobile Money"] += parseFloat(d.mtn || 0) || 0;
            paymentDistribution["Orange Money"] += parseFloat(d.orange || 0) || 0;
            return;
          }
        } catch { /* fall through to the generic bucket */ }
      }
      if (paymentDistribution[method] !== undefined) {
        paymentDistribution[method] += parseFloat(s.totalAmount);
      } else {
        paymentDistribution[method] = parseFloat(s.totalAmount);
      }
    });

    const paymentMethodChart = Object.entries(paymentDistribution).map(([name, value]) => ({
      name,
      value: Math.round(value),
    }));

    // 7. Sales Over Time (Curve chart representation)
    // Group either by hour (today/yesterday) or by day (week/month) or by month (year)
    const timeSeriesMap: Record<string, number> = {};

    if (range === "today" || range === "yesterday") {
      // Group by hours 0 to 23
      for (let h = 8; h <= 20; h++) {
        timeSeriesMap[`${h}:00`] = 0;
      }
      activeSales.forEach(s => {
        const h = new Date(s.saleDate).getHours();
        const key = `${h}:00`;
        if (timeSeriesMap[key] !== undefined) {
          timeSeriesMap[key] += parseFloat(s.totalAmount);
        } else {
          timeSeriesMap[key] = parseFloat(s.totalAmount);
        }
      });
    } else {
      // Group by calendar date string
      activeSales.forEach(s => {
        const dStr = new Date(s.saleDate).toLocaleDateString("en-US", { month: "short", day: "numeric" });
        timeSeriesMap[dStr] = (timeSeriesMap[dStr] || 0) + parseFloat(s.totalAmount);
      });
    }

    const salesTimeline = Object.entries(timeSeriesMap).map(([label, value]) => ({
      label,
      amount: Math.round(value),
    }));

    // Stock value calculations (Total replacement value & potential sales value)
    let totalStockCostValue = 0;
    let totalStockRetailValue = 0;
    allProducts.forEach(p => {
      totalStockCostValue += parseFloat(p.costPrice) * p.quantity;
      totalStockRetailValue += parseFloat(p.sellingPrice) * p.quantity;
    });

    const payload = {
      range,
      totalRevenue: Math.round(totalRevenue),
      totalProfit: Math.round(totalProfit),
      totalProductSellingPrice: Math.round(totalProductSellingPrice),
      totalProductCostPrice: Math.round(totalProductCostPrice),
      totalNetProfit: Math.round(totalNetProfit),
      discountGiven: Math.round(discountGiven),
      voidedRevenue: Math.round(voidedRevenue),
      totalTransactions,
      periodSoldLines,
      stockValue: {
        cost: Math.round(totalStockCostValue),
        retail: Math.round(totalStockRetailValue),
        potentialProfit: Math.round(totalStockRetailValue - totalStockCostValue),
      },
      counts: {
        products: allProducts.length,
        categories: allCategories.length,
        customers: allCustomers.length,
        suppliers: allSuppliers.length,
        lowStock: lowStockItems.length,
        outOfStock: outOfStockItems.length,
      },
      lowStockItems,
      outOfStockItems,
      bestSellers,
      leastSellers,
      categoryDistribution,
      cashierPerformance,
      paymentMethodChart,
      salesTimeline,
    };

    if (!isOwner) {
      // Cashiers never see cost, profit or stock-cost figures
      const hide = <T extends { costPrice: string }>(p: T): T => ({ ...p, costPrice: "0.00" });
      payload.totalProfit = 0;
      payload.totalProductCostPrice = 0;
      payload.totalNetProfit = 0;
      payload.stockValue = { cost: 0, retail: payload.stockValue.retail, potentialProfit: 0 };
      payload.lowStockItems = payload.lowStockItems.map(hide);
      payload.outOfStockItems = payload.outOfStockItems.map(hide);
    }

    return NextResponse.json(payload);

  } catch (error: any) {
    console.error("Reports generation error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
