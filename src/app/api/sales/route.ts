import { NextResponse } from "next/server";
import { db } from "@/db";
import { sales, salesItems, products, customers, inventoryLogs, auditLogs } from "@/db/schema";
import { eq, desc, sql, inArray } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const PAYMENT_METHODS = ["Cash", "MTN Mobile Money", "Orange Money", "Split Payments", "Credit (Pay Later)"];

function money(n: number) {
  return Math.round(n * 100) / 100;
}

function handleError(error: unknown, label: string) {
  if (error instanceof HttpError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(label, error);
  const msg = error instanceof Error ? error.message : "Unexpected server error";
  return NextResponse.json({ error: msg }, { status: 500 });
}

/* ------------------------------------------------------------------ */
/* GET: list sales or fetch one receipt with its items                 */
/* ------------------------------------------------------------------ */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;
    const isOwner = auth.session.role === "owner";

    const { searchParams } = new URL(request.url);
    const receiptNum = searchParams.get("receiptNumber");

    if (receiptNum) {
      const found = await db.select().from(sales).where(eq(sales.receiptNumber, receiptNum)).limit(1);
      if (found.length === 0) return NextResponse.json({ error: "Sale not found" }, { status: 404 });
      const sale = found[0];
      const items = await db.select().from(salesItems).where(eq(salesItems.saleId, sale.id));
      if (!isOwner) {
        // Cashiers never see cost or profit
        return NextResponse.json({
          sale: { ...sale, totalProfit: "0.00" },
          items: items.map((i) => ({ ...i, costPrice: "0.00" })),
        });
      }
      return NextResponse.json({ sale, items });
    }

    const list = await db.select().from(sales).orderBy(desc(sales.saleDate));
    return NextResponse.json(isOwner ? list : list.map((s) => ({ ...s, totalProfit: "0.00" })));
  } catch (error) {
    return handleError(error, "Sales list error:");
  }
}

/* ------------------------------------------------------------------ */
/* POST: checkout (single atomic transaction)                          */
/* ------------------------------------------------------------------ */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    if (!auth.ok) return auth.response;
    const { session } = auth;

    const body = await request.json();
    const { customerId, discountAmount, paymentMethod, paymentDetails, items } = body;

    if (!Array.isArray(items) || items.length === 0) {
      throw new HttpError(400, "No products added to checkout.");
    }
    if (!PAYMENT_METHODS.includes(paymentMethod)) {
      throw new HttpError(400, "A valid payment method is required.");
    }

    // Merge duplicate lines and validate quantities / discounts
    const wanted = new Map<number, { quantity: number; discount: number }>();
    const customRaw: Record<string, unknown>[] = [];
    for (const raw of items) {
      // "Custom" lines are one-off items typed at the till (not in the product list)
      if (raw && raw.custom === true) {
        customRaw.push(raw);
        continue;
      }
      const productId = parseInt(raw.productId, 10);
      const quantity = Number(raw.quantity); // Number (not parseInt) so 1.5 is rejected, not rounded
      const discount = raw.discount === undefined || raw.discount === "" ? 0 : parseFloat(raw.discount);
      if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity <= 0) {
        throw new HttpError(400, "Each item needs a valid product and a whole-number quantity above zero.");
      }
      if (!Number.isFinite(discount) || discount < 0) {
        throw new HttpError(400, "Discounts cannot be negative.");
      }
      const prev = wanted.get(productId);
      wanted.set(productId, { quantity: (prev?.quantity || 0) + quantity, discount: Math.max(prev?.discount || 0, discount) });
    }

    const isOwner = session.role === "owner";
    const customLines = customRaw.map((raw) => {
      const name = String(raw.name ?? "").trim().replace(/\s+/g, " ");
      const price = parseFloat(String(raw.sellingPrice));
      const quantity = Number(raw.quantity); // Number (not parseInt) so 1.5 is rejected, not rounded
      const discount = raw.discount === undefined || raw.discount === "" ? 0 : parseFloat(String(raw.discount));
      if (name.length < 2 || name.length > 120) throw new HttpError(400, "A custom item needs a name (2 to 120 characters).");
      if (!Number.isFinite(price) || price <= 0 || price > 100_000_000) throw new HttpError(400, `Enter a valid price for "${name}".`);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10000) throw new HttpError(400, `Enter a valid quantity for "${name}".`);
      if (!Number.isFinite(discount) || discount < 0 || discount > price) throw new HttpError(400, `Invalid discount on "${name}".`);
      // Cost of a one-off item is unknown unless the owner types it. Without it we count NO profit
      // on the line (cost = price paid) so the profit figures are never overstated.
      let cost = price - discount;
      if (isOwner && raw.costPrice !== undefined && raw.costPrice !== "") {
        const c = parseFloat(String(raw.costPrice));
        if (!Number.isFinite(c) || c < 0) throw new HttpError(400, `Invalid cost price for "${name}".`);
        cost = c;
      }
      return { name, price, quantity, discount, cost, subtotal: money((price - discount) * quantity) };
    });
    if (wanted.size === 0 && customLines.length === 0) {
      throw new HttpError(400, "No products added to checkout.");
    }

    const requestedSaleDiscount = discountAmount === undefined || discountAmount === "" ? 0 : parseFloat(discountAmount);
    if (!Number.isFinite(requestedSaleDiscount) || requestedSaleDiscount < 0) {
      throw new HttpError(400, "Discount cannot be negative.");
    }

    const result = await db.transaction(async (tx) => {
      // One checkout at a time gets a receipt number (prevents duplicates)
      await tx.execute(sql`SELECT pg_advisory_xact_lock(7001)`);
      const maxRow = await tx.execute(
        sql`SELECT COALESCE(MAX(CAST(SUBSTRING(receipt_number FROM 5) AS INTEGER)), 100000) AS max FROM sales WHERE receipt_number ~ '^LES-[0-9]+$'`
      );
      const receiptNumber = `LES-${parseInt(String((maxRow.rows[0] as { max: string | number }).max), 10) + 1}`;

      // Lock the product rows (sorted ids = no deadlocks) and read FRESH prices & stock
      const ids = [...wanted.keys()].sort((a, b) => a - b);
      const locked = ids.length
        ? await tx.select().from(products).where(inArray(products.id, ids)).orderBy(products.id).for("update")
        : [];
      const byId = new Map(locked.map((p) => [p.id, p]));

      let linesTotal = 0;
      let costTotal = 0;
      const lines = ids.map((pid) => {
        const prod = byId.get(pid);
        if (!prod) throw new HttpError(400, `Product ID ${pid} was not found.`);
        const w = wanted.get(pid)!;
        if (prod.quantity < w.quantity) {
          throw new HttpError(400, `Insufficient stock for '${prod.name}'. Available: ${prod.quantity}, requested: ${w.quantity}.`);
        }
        const price = parseFloat(prod.sellingPrice); // always the database price
        const cost = parseFloat(prod.costPrice);
        if (w.discount > price) throw new HttpError(400, `Discount on '${prod.name}' cannot exceed its price.`);
        const subtotal = money((price - w.discount) * w.quantity);
        linesTotal += subtotal;
        costTotal += cost * w.quantity;
        return { prod, qty: w.quantity, price, cost, discount: w.discount, subtotal };
      });

      for (const c of customLines) {
        linesTotal += c.subtotal;
        costTotal += c.cost * c.quantity;
      }
      linesTotal = money(linesTotal);
      if (requestedSaleDiscount > linesTotal) throw new HttpError(400, "Discount cannot exceed the bill total.");
      const bill = money(linesTotal - requestedSaleDiscount);
      const profit = money(bill - costTotal);

      // Customer (required for credit sales)
      let customer: typeof customers.$inferSelect | null = null;
      if (customerId) {
        const c = await tx.select().from(customers).where(eq(customers.id, parseInt(customerId, 10))).for("update").limit(1);
        customer = c[0] || null;
      }
      if (paymentMethod === "Credit (Pay Later)" && !customer) {
        throw new HttpError(400, "Credit sales need a registered customer. Select or add one first.");
      }

      // Split payments must add up exactly
      let storedDetails: string | null = null;
      if (paymentMethod === "Split Payments") {
        const cash = money(parseFloat(paymentDetails?.cash || "0") || 0);
        const mtn = money(parseFloat(paymentDetails?.mtn || "0") || 0);
        const orange = money(parseFloat(paymentDetails?.orange || "0") || 0);
        if (cash < 0 || mtn < 0 || orange < 0) throw new HttpError(400, "Split amounts cannot be negative.");
        if (Math.abs(cash + mtn + orange - bill) > 0.5) {
          throw new HttpError(400, `Split amounts (${(cash + mtn + orange).toLocaleString()}) must equal the bill (${bill.toLocaleString()}).`);
        }
        storedDetails = JSON.stringify({ cash, mtn, orange });
      }

      const [sale] = await tx.insert(sales).values({
        receiptNumber,
        cashierId: session.uid,
        cashierName: session.username,
        customerId: customer?.id ?? null,
        customerName: customer?.name || "Walk-In Customer",
        saleDate: new Date(),
        totalAmount: bill.toFixed(2),
        discountAmount: requestedSaleDiscount.toFixed(2),
        paymentMethod,
        paymentDetails: storedDetails,
        totalProfit: profit.toFixed(2),
        status: "Completed",
      }).returning();

      for (const l of lines) {
        await tx.insert(salesItems).values({
          saleId: sale.id,
          productId: l.prod.id,
          productName: l.prod.name,
          quantity: l.qty,
          sellingPrice: l.price.toFixed(2),
          costPrice: l.cost.toFixed(2),
          discount: l.discount.toFixed(2),
          subtotal: l.subtotal.toFixed(2),
        });
        // Atomic decrement (row is already locked, so this cannot oversell)
        await tx.update(products).set({ quantity: sql`${products.quantity} - ${l.qty}` }).where(eq(products.id, l.prod.id));
        await tx.insert(inventoryLogs).values({
          productId: l.prod.id,
          type: "Stock Out",
          quantity: -l.qty,
          reason: `Sale checkout receipt ${receiptNumber}`,
          performedBy: session.username,
        });
      }

      for (const c of customLines) {
        await tx.insert(salesItems).values({
          saleId: sale.id,
          productId: null,
          productName: c.name,
          quantity: c.quantity,
          sellingPrice: c.price.toFixed(2),
          costPrice: c.cost.toFixed(2),
          discount: c.discount.toFixed(2),
          subtotal: c.subtotal.toFixed(2),
        });
      }

      if (customer) {
        await tx.update(customers).set({
          purchaseCount: sql`${customers.purchaseCount} + 1`,
          ...(paymentMethod === "Credit (Pay Later)"
            ? { outstandingBalance: sql`${customers.outstandingBalance} + ${bill.toFixed(2)}::numeric` }
            : {}),
        }).where(eq(customers.id, customer.id));
      }

      await tx.insert(auditLogs).values({
        action: "Sale Completed",
        details: `Receipt ${receiptNumber}, ${lines.length + customLines.length} item line(s), total ${bill.toLocaleString()} XAF, paid by ${paymentMethod}.` +
          (customLines.length ? ` Unregistered item(s): ${customLines.map((c) => `${c.name} x${c.quantity} @ ${c.price.toLocaleString()}`).join("; ")}.` : ""),
        performedBy: session.username,
        role: session.role,
      });

      return {
        sale,
        items: [
          ...lines.map((l) => ({
            productId: l.prod.id as number | null,
            productName: l.prod.name,
            quantity: l.qty,
            sellingPrice: l.price.toFixed(2),
            discount: l.discount.toFixed(2),
            subtotal: l.subtotal.toFixed(2),
          })),
          ...customLines.map((c) => ({
            productId: null as number | null,
            productName: c.name,
            quantity: c.quantity,
            sellingPrice: c.price.toFixed(2),
            discount: c.discount.toFixed(2),
            subtotal: c.subtotal.toFixed(2),
          })),
        ],
      };
    });

    const safeSale = session.role === "owner" ? result.sale : { ...result.sale, totalProfit: "0.00" };
    return NextResponse.json({
      success: true,
      receiptNumber: result.sale.receiptNumber,
      saleId: result.sale.id,
      sale: safeSale,
      items: result.items,
    });
  } catch (error) {
    return handleError(error, "POS checkout error:");
  }
}

/* ------------------------------------------------------------------ */
/* PUT: void a sale (owner only, atomic)                               */
/* ------------------------------------------------------------------ */
export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const { session } = auth;

    const { receiptNumber } = await request.json();
    if (!receiptNumber) throw new HttpError(400, "Receipt number is required to void.");

    await db.transaction(async (tx) => {
      const found = await tx.select().from(sales).where(eq(sales.receiptNumber, receiptNumber)).for("update").limit(1);
      if (found.length === 0) throw new HttpError(404, "Transaction not found.");
      const sale = found[0];
      if (sale.status === "Voided") throw new HttpError(400, "This transaction has already been voided.");

      await tx.update(sales).set({ status: "Voided" }).where(eq(sales.id, sale.id));

      const items = await tx.select().from(salesItems).where(eq(salesItems.saleId, sale.id));
      for (const item of items) {
        if (!item.productId) continue;
        await tx.update(products).set({ quantity: sql`${products.quantity} + ${item.quantity}` }).where(eq(products.id, item.productId));
        await tx.insert(inventoryLogs).values({
          productId: item.productId,
          type: "Returned",
          quantity: item.quantity,
          reason: `Restored stock from voided transaction ${receiptNumber}`,
          performedBy: session.username,
        });
      }

      if (sale.customerId) {
        await tx.update(customers).set({
          purchaseCount: sql`GREATEST(${customers.purchaseCount} - 1, 0)`,
          ...(sale.paymentMethod === "Credit (Pay Later)"
            ? { outstandingBalance: sql`GREATEST(${customers.outstandingBalance} - ${sale.totalAmount}::numeric, 0)` }
            : {}),
        }).where(eq(customers.id, sale.customerId));
      }

      await tx.insert(auditLogs).values({
        action: "Sale Cancelled",
        details: `Voided transaction ${receiptNumber}. Stock restored${sale.paymentMethod === "Credit (Pay Later)" ? " and customer credit reversed" : ""}.`,
        performedBy: session.username,
        role: session.role,
      });
    });

    return NextResponse.json({ success: true, message: `Transaction ${receiptNumber} successfully voided.` });
  } catch (error) {
    return handleError(error, "Void sale error:");
  }
}

/* ------------------------------------------------------------------ */
/* DELETE: remove a VOIDED sale record only (owner)                    */
/* Completed sales can never be deleted: void them instead so stock    */
/* and the audit trail stay correct.                                   */
/* ------------------------------------------------------------------ */
export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const { session } = auth;

    const idStr = new URL(request.url).searchParams.get("id");
    if (!idStr) throw new HttpError(400, "Invoice/Sale ID is required.");
    const id = parseInt(idStr, 10);

    const found = await db.select().from(sales).where(eq(sales.id, id)).limit(1);
    if (found.length === 0) throw new HttpError(404, "Transaction invoice not found.");
    const sale = found[0];
    if (sale.status !== "Voided") {
      throw new HttpError(400, "Only voided invoices can be deleted. Void the sale first (this restores stock).");
    }

    await db.transaction(async (tx) => {
      await tx.delete(salesItems).where(eq(salesItems.saleId, id));
      await tx.delete(sales).where(eq(sales.id, id));
      await tx.insert(auditLogs).values({
        action: "Invoice History Deleted",
        details: `Deleted voided invoice '${sale.receiptNumber}' (bill ${sale.totalAmount} XAF).`,
        performedBy: session.username,
        role: session.role,
      });
    });

    return NextResponse.json({ success: true, message: `Invoice #${sale.receiptNumber} was deleted.` });
  } catch (error) {
    return handleError(error, "Invoice deletion error:");
  }
}
