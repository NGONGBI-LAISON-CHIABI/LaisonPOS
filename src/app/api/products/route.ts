import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/db";
import { products, categories, suppliers, inventoryLogs, auditLogs } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner", "cashier"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    // Select all products and categories
    const allProducts = await db.select().from(products).orderBy(products.name);
    // Cashiers never receive cost prices (profit margins stay private to the owner)
    if (role !== "owner") {
      return NextResponse.json(allProducts.map((p) => ({ ...p, costPrice: "0.00" })));
    }
    return NextResponse.json(allProducts);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const body = await request.json();

    // Check if this is a bulk import
    if (body.bulkImport && Array.isArray(body.items)) {
      const { items } = body;
      const importedProducts = [];
      const errors = [];

      // Fetch categories & suppliers to match or create on-the-fly
      const existingCats = await db.select().from(categories);
      const existingSups = await db.select().from(suppliers);

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const rowNum = i + 1;

        // Validation
        const name = item.name || item["Product Name"];
        const rawCategory = item.category || item["Category"] || "General Merchandise";
        const costPrice = parseFloat(item.costPrice || item["Cost Price"] || "0");
        const sellingPrice = parseFloat(item.sellingPrice || item["Selling Price"] || "0");
        const quantity = parseInt(item.quantity || item["Quantity"] || "0", 10);
        const barcode = item.barcode || item["Barcode"] || `999${Math.floor(100000 + Math.random() * 900000)}`;
        const sku = item.sku || item["SKU"] || `SKU-${name?.substring(0,3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
        const rawSupplier = item.supplier || item["Supplier"] || "";
        const unit = item.unit || item["Unit"] || "Piece";

        if (!name) {
          errors.push(`Row ${rowNum}: Product Name is missing.`);
          continue;
        }
        if (sellingPrice < costPrice) {
          errors.push(`Row ${rowNum} (${name}): Selling Price (${sellingPrice}) cannot be lower than Cost Price (${costPrice}).`);
          continue;
        }

        // Match or create category
        let categoryId: number | null = null;
        const matchedCat = existingCats.find(c => c.name.toLowerCase() === rawCategory.toLowerCase());
        if (matchedCat) {
          categoryId = matchedCat.id;
        } else if (rawCategory) {
          const newCat = await db.insert(categories).values({ name: rawCategory, description: "Auto-created during import" }).returning();
          existingCats.push(newCat[0]);
          categoryId = newCat[0].id;
        }

        // Match or create supplier
        let supplierId: number | null = null;
        if (rawSupplier) {
          const matchedSup = existingSups.find(s => s.name.toLowerCase() === rawSupplier.toLowerCase());
          if (matchedSup) {
            supplierId = matchedSup.id;
          } else {
            const newSup = await db.insert(suppliers).values({ name: rawSupplier, productsSupplied: "Auto-created during import" }).returning();
            existingSups.push(newSup[0]);
            supplierId = newSup[0].id;
          }
        }

        try {
          // Check for existing product by SKU/Barcode
          const checkSku = await db.select().from(products).where(eq(products.sku, sku)).limit(1);
          const checkBarcode = await db.select().from(products).where(eq(products.barcode, barcode)).limit(1);

          if (checkSku.length > 0) {
            // Update quantity
            const existingProd = checkSku[0];
            const newQty = existingProd.quantity + quantity;
            const updated = await db.update(products).set({
              quantity: newQty,
              costPrice: costPrice > 0 ? costPrice.toFixed(2) : existingProd.costPrice,
              sellingPrice: sellingPrice > 0 ? sellingPrice.toFixed(2) : existingProd.sellingPrice,
            }).where(eq(products.id, existingProd.id)).returning();

            // Stock log
            await db.insert(inventoryLogs).values({
              productId: existingProd.id,
              type: "Stock In",
              quantity: quantity,
              reason: "Bulk Excel Import Update",
              performedBy: performedBy || "unknown",
            });

            importedProducts.push(updated[0]);
          } else if (checkBarcode.length > 0) {
            const existingProd = checkBarcode[0];
            const newQty = existingProd.quantity + quantity;
            const updated = await db.update(products).set({
              quantity: newQty,
            }).where(eq(products.id, existingProd.id)).returning();

            await db.insert(inventoryLogs).values({
              productId: existingProd.id,
              type: "Stock In",
              quantity: quantity,
              reason: "Bulk Excel Import Update",
              performedBy: performedBy || "unknown",
            });

            importedProducts.push(updated[0]);
          } else {
            // Insert new product
            const inserted = await db.insert(products).values({
              name,
              sku,
              barcode,
              qrCode: `QR-${barcode}`,
              categoryId,
              brand: item.brand || "Imported",
              supplierId,
              unit,
              costPrice: costPrice.toFixed(2),
              sellingPrice: sellingPrice.toFixed(2),
              quantity,
              minStockLevel: parseInt(item.minStockLevel || "5", 10),
              description: item.description || "Imported via Excel sheet",
            }).returning();

            // Stock log
            await db.insert(inventoryLogs).values({
              productId: inserted[0].id,
              type: "Stock In",
              quantity: quantity,
              reason: "Bulk Excel Import",
              performedBy: performedBy || "unknown",
            });

            importedProducts.push(inserted[0]);
          }
        } catch (dbErr: any) {
          errors.push(`Row ${rowNum} (${name}): Database Error - ${dbErr.message}`);
        }
      }

      // Log bulk upload
      await db.insert(auditLogs).values({
        action: "Excel Import Completed",
        details: `Imported/Updated ${importedProducts.length} products. Errors encountered: ${errors.length}`,
        performedBy: performedBy || "unknown",
        role: role || "owner",
      });

      return NextResponse.json({
        success: errors.length < items.length,
        importedCount: importedProducts.length,
        errors,
        products: importedProducts,
      });
    }

    // Single product addition
    const {
      name,
      sku,
      barcode,
      categoryId,
      brand,
      supplierId,
      unit,
      costPrice,
      sellingPrice,
      quantity,
      minStockLevel,
      description,
      imageUrl } = body;

    if (!name || !sku || !barcode || !unit || costPrice === undefined || sellingPrice === undefined) {
      return NextResponse.json({ error: "Required fields are missing: Name, SKU, Barcode, Unit, Cost Price, Selling Price." }, { status: 400 });
    }

    if (!(parseFloat(costPrice) >= 0) || !(parseFloat(sellingPrice) >= 0)) {
      return NextResponse.json({ error: "Prices must be valid non-negative numbers." }, { status: 400 });
    }
    // Check duplicate SKU or Barcode
    const checkSku = await db.select().from(products).where(eq(products.sku, sku)).limit(1);
    if (checkSku.length > 0) {
      return NextResponse.json({ error: `SKU '${sku}' already exists.` }, { status: 400 });
    }
    const checkBarcode = await db.select().from(products).where(eq(products.barcode, barcode)).limit(1);
    if (checkBarcode.length > 0) {
      return NextResponse.json({ error: `Barcode '${barcode}' already exists.` }, { status: 400 });
    }

    const inserted = await db.insert(products).values({
      name,
      sku,
      barcode,
      qrCode: `QR-${barcode}`,
      categoryId: categoryId ? parseInt(categoryId, 10) : null,
      brand: brand || "",
      supplierId: supplierId ? parseInt(supplierId, 10) : null,
      unit,
      costPrice: parseFloat(costPrice).toFixed(2),
      sellingPrice: parseFloat(sellingPrice).toFixed(2),
      quantity: parseInt(quantity || "0", 10),
      minStockLevel: parseInt(minStockLevel || "5", 10),
      imageUrl: imageUrl || "",
      description: description || "",
    }).returning();

    const newProd = inserted[0];

    // Log Stock In
    await db.insert(inventoryLogs).values({
      productId: newProd.id,
      type: "Stock In",
      quantity: newProd.quantity,
      reason: "Initial Product Creation Stock",
      performedBy: performedBy || "unknown",
    });

    // Log action
    await db.insert(auditLogs).values({
      action: "Product Added",
      details: `Added product '${name}' with SKU: ${sku}, Stock: ${quantity}`,
      performedBy: performedBy || "unknown",
      role: role || "owner",
    });

    return NextResponse.json(newProd);
  } catch (error: any) {
    console.error("Product creation error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const {
      id,
      name,
      sku,
      barcode,
      categoryId,
      brand,
      supplierId,
      unit,
      costPrice,
      sellingPrice,
      quantity, // represents direct stock adjustment if provided
      minStockLevel,
      description,
      imageUrl,
      stockAdjustType, // "Stock In", "Damaged", "Returned", "Manual Adjustment"
      stockAdjustQty,
      stockAdjustReason
    } = await request.json();

    if (!id) {
      return NextResponse.json({ error: "Product ID is required." }, { status: 400 });
    }

    const orig = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (orig.length === 0) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const origProduct = orig[0];

    // Check duplicate SKU/Barcode if changed
    if (sku && sku !== origProduct.sku) {
      const checkSku = await db.select().from(products).where(eq(products.sku, sku)).limit(1);
      if (checkSku.length > 0) {
        return NextResponse.json({ error: `SKU '${sku}' is already taken.` }, { status: 400 });
      }
    }
    if (barcode && barcode !== origProduct.barcode) {
      const checkBarcode = await db.select().from(products).where(eq(products.barcode, barcode)).limit(1);
      if (checkBarcode.length > 0) {
        return NextResponse.json({ error: `Barcode '${barcode}' is already taken.` }, { status: 400 });
      }
    }

    // Determine new quantity
    let finalQty = origProduct.quantity;
    if (stockAdjustQty !== undefined && stockAdjustQty !== 0 && stockAdjustType) {
      const adjAmount = parseInt(stockAdjustQty, 10);
      if (!Number.isInteger(adjAmount)) {
        return NextResponse.json({ error: "Stock adjustment must be a whole number." }, { status: 400 });
      }
      // Atomic: never goes below zero, safe if a sale happens at the same moment
      const adjusted = await db.update(products)
        .set({ quantity: sql`${products.quantity} + ${adjAmount}` })
        .where(sql`${products.id} = ${id} AND ${products.quantity} + ${adjAmount} >= 0`)
        .returning({ quantity: products.quantity });
      if (adjusted.length === 0) {
        return NextResponse.json({ error: "Adjustment would make stock negative." }, { status: 400 });
      }
      finalQty = adjusted[0].quantity;

      // Log inventory movement
      await db.insert(inventoryLogs).values({
        productId: id,
        type: stockAdjustType,
        quantity: adjAmount,
        reason: stockAdjustReason || "Manual inventory adjustment",
        performedBy: performedBy || "unknown",
      });
    }

    const updated = await db.update(products).set({
      name: name || origProduct.name,
      sku: sku || origProduct.sku,
      barcode: barcode || origProduct.barcode,
      categoryId: categoryId !== undefined ? (categoryId ? parseInt(categoryId, 10) : null) : origProduct.categoryId,
      brand: brand !== undefined ? brand : origProduct.brand,
      supplierId: supplierId !== undefined ? (supplierId ? parseInt(supplierId, 10) : null) : origProduct.supplierId,
      unit: unit || origProduct.unit,
      costPrice: costPrice !== undefined ? parseFloat(costPrice).toFixed(2) : origProduct.costPrice,
      sellingPrice: sellingPrice !== undefined ? parseFloat(sellingPrice).toFixed(2) : origProduct.sellingPrice,
      minStockLevel: minStockLevel !== undefined ? parseInt(minStockLevel, 10) : origProduct.minStockLevel,
      description: description !== undefined ? description : origProduct.description,
      imageUrl: imageUrl !== undefined ? imageUrl : origProduct.imageUrl,
    }).where(eq(products.id, id)).returning();

    // Log edit action
    await db.insert(auditLogs).values({
      action: "Product Edited",
      details: `Updated product '${updated[0].name}' (${updated[0].sku}). Stock adjusted? ${stockAdjustType ? "Yes: " + stockAdjustType : "No"}`,
      performedBy: performedBy || "unknown",
      role: role || "owner",
    });

    return NextResponse.json(updated[0]);
  } catch (error: any) {
    console.error("Product update error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const { searchParams } = new URL(request.url);
    const idStr = searchParams.get("id");

    if (!idStr) {
      return NextResponse.json({ error: "Product ID is required." }, { status: 400 });
    }

    const id = parseInt(idStr, 10);

    const orig = await db.select().from(products).where(eq(products.id, id)).limit(1);
    if (orig.length === 0) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const productToDelete = orig[0];

    // Restrict deletion to owner only
    if (role !== "owner") {
      return NextResponse.json({ error: "Access Denied: Only Owners can permanently delete products." }, { status: 403 });
    }

    await db.delete(products).where(eq(products.id, id));

    // Audit log
    await db.insert(auditLogs).values({
      action: "Product Deleted",
      details: `Permanently deleted product '${productToDelete.name}' with SKU: ${productToDelete.sku}`,
      performedBy,
      role,
    });

    return NextResponse.json({ success: true, message: `Product '${productToDelete.name}' deleted successfully.` });
  } catch (error: any) {
    console.error("Product deletion error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
