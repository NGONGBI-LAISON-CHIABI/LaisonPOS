import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { db } from "@/db";
import { categories, auditLogs } from "@/db/schema";
import { eq } from "drizzle-orm";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner", "cashier"]);
    if (!auth.ok) return auth.response;
    const performedBy = auth.session.username;
    const role = auth.session.role;
    const list = await db.select().from(categories).orderBy(categories.name);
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
    const { name, description } = await request.json();
    if (!name) {
      return NextResponse.json({ error: "Category name is required" }, { status: 400 });
    }

    const inserted = await db.insert(categories).values({
      name,
      description,
    }).returning();

    // Log action
    await db.insert(auditLogs).values({
      action: "Category Added",
      details: `Created new category: '${name}'`,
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
    const { id, name, description } = await request.json();
    if (!id || !name) {
      return NextResponse.json({ error: "Category ID and name are required" }, { status: 400 });
    }

    const updated = await db.update(categories).set({
      name,
      description,
    }).where(eq(categories.id, id)).returning();

    // Log action
    await db.insert(auditLogs).values({
      action: "Category Edited",
      details: `Updated category ID ${id} to name '${name}'`,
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
      return NextResponse.json({ error: "Category ID is required" }, { status: 400 });
    }

    const id = parseInt(idStr, 10);

    // Get name before deletion for audit log
    const cat = await db.select().from(categories).where(eq(categories.id, id)).limit(1);
    if (cat.length === 0) {
      return NextResponse.json({ error: "Category not found" }, { status: 404 });
    }

    await db.delete(categories).where(eq(categories.id, id));

    // Log action
    await db.insert(auditLogs).values({
      action: "Category Deleted",
      details: `Deleted category '${cat[0].name}'`,
      performedBy,
      role,
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
