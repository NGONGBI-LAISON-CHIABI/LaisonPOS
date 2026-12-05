import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/db";
import { suppliers, auditLogs } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner", "cashier"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const list = await db.select().from(suppliers).orderBy(suppliers.name);
    return NextResponse.json(list);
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
    const { name, phone, email, address, productsSupplied } = await request.json();
    if (!name) {
      return NextResponse.json({ error: "Supplier name is required" }, { status: 400 });
    }

    const inserted = await db.insert(suppliers).values({
      name,
      phone,
      email,
      address,
      productsSupplied,
    }).returning();

    // Log action
    await db.insert(auditLogs).values({
      action: "Supplier Added",
      details: `Created supplier: '${name}'`,
      performedBy: performedBy || "unknown",
      role: role || "owner",
    });

    return NextResponse.json(inserted[0]);
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const { id, name, phone, email, address, productsSupplied } = await request.json();
    if (!id || !name) {
      return NextResponse.json({ error: "Supplier ID and name are required" }, { status: 400 });
    }

    const updated = await db.update(suppliers).set({
      name,
      phone,
      email,
      address,
      productsSupplied,
    }).where(eq(suppliers.id, id)).returning();

    // Log action
    await db.insert(auditLogs).values({
      action: "Supplier Edited",
      details: `Updated supplier ID ${id} to name '${name}'`,
      performedBy: performedBy || "unknown",
      role: role || "owner",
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
      return NextResponse.json({ error: "Supplier ID is required" }, { status: 400 });
    }

    const id = parseInt(idStr, 10);

    const supObj = await db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1);
    if (supObj.length === 0) {
      return NextResponse.json({ error: "Supplier not found" }, { status: 404 });
    }

    await db.delete(suppliers).where(eq(suppliers.id, id));

    // Log action
    await db.insert(auditLogs).values({
      action: "Supplier Deleted",
      details: `Deleted supplier '${supObj[0].name}'`,
      performedBy,
      role,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
