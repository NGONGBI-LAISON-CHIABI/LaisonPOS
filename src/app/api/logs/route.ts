import { NextResponse } from "next/server";
import { db } from "@/db";
import { auditLogs, inventoryLogs, products } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type"); // "audit" or "inventory"

    if (type === "inventory") {
      // Fetch inventory movement logs along with product detail
      const logs = await db.select().from(inventoryLogs).orderBy(desc(inventoryLogs.createdAt));
      const prods = await db.select().from(products);
      
      const combined = logs.map(l => {
        const product = prods.find(p => p.id === l.productId);
        return {
          ...l,
          productName: product ? product.name : "Unknown Product",
          productSku: product ? product.sku : "N/A",
          productUnit: product ? product.unit : "Piece",
        };
      });

      return NextResponse.json(combined);
    }

    // Default: Return Audit Logs
    const list = await db.select().from(auditLogs).orderBy(desc(auditLogs.timestamp));
    return NextResponse.json(list);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
