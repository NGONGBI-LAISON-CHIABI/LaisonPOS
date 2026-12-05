import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/db";
import { customers, auditLogs } from "@/db/schema";
import { eq, sql } from "drizzle-orm";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner", "cashier"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const list = await db.select().from(customers).orderBy(customers.name);
    return NextResponse.json(list);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner", "cashier"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const { name, phone, address, outstandingBalance } = await request.json();
    if (!name) {
      return NextResponse.json({ error: "Customer name is required" }, { status: 400 });
    }

    const inserted = await db.insert(customers).values({
      name,
      phone,
      address,
      outstandingBalance: role === "owner" ? (outstandingBalance || "0.00") : "0.00",
      purchaseCount: 0,
    }).returning();

    // Log action
    await db.insert(auditLogs).values({
      action: "Customer Created",
      details: `Created customer record: '${name}'`,
      performedBy: performedBy || "unknown",
      role: role || "cashier",
    });

    return NextResponse.json(inserted[0]);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner", "cashier"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const { id, name, phone, address, outstandingBalance, recordPayment, paymentMethod } = await request.json();
    if (!id) {
      return NextResponse.json({ error: "Customer ID is required" }, { status: 400 });
    }

    // Record a payment received against the customer's credit balance (owner or cashier)
    if (recordPayment !== undefined) {
      const amount = parseFloat(recordPayment);
      if (!(amount > 0)) {
        return NextResponse.json({ error: "Payment amount must be greater than zero." }, { status: 400 });
      }
      const paid = await db.update(customers)
        .set({ outstandingBalance: sql`GREATEST(${customers.outstandingBalance} - ${amount.toFixed(2)}::numeric, 0)` })
        .where(eq(customers.id, id)).returning();
      if (paid.length === 0) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
      await db.insert(auditLogs).values({
        action: "Customer Payment Received",
        details: `Received ${amount.toLocaleString()} XAF (${paymentMethod || "Cash"}) from '${paid[0].name}'. New balance: ${paid[0].outstandingBalance} XAF`,
        performedBy,
        role,
      });
      return NextResponse.json(paid[0]);
    }

    if (!name) {
      return NextResponse.json({ error: "Customer name is required" }, { status: 400 });
    }

    const patch: Record<string, unknown> = { name, phone, address };
    // Only the owner may edit a balance by hand; cashiers use "record payment"
    if (role === "owner" && outstandingBalance !== undefined) {
      patch.outstandingBalance = outstandingBalance || "0.00";
    }
    const updated = await db.update(customers).set(patch).where(eq(customers.id, id)).returning();

    // Log action
    await db.insert(auditLogs).values({
      action: "Customer Edited",
      details: `Updated customer details for ID ${id} ('${name}')`,
      performedBy: performedBy || "unknown",
      role: role || "cashier",
    });

    return NextResponse.json(updated[0]);
  } catch (error: any) {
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
      return NextResponse.json({ error: "Customer ID is required" }, { status: 400 });
    }

    const id = parseInt(idStr, 10);

    const custObj = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    if (custObj.length === 0) {
      return NextResponse.json({ error: "Customer not found" }, { status: 404 });
    }

    await db.delete(customers).where(eq(customers.id, id));

    // Log action
    await db.insert(auditLogs).values({
      action: "Customer Deleted",
      details: `Deleted customer profile '${custObj[0].name}'`,
      performedBy,
      role,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
