import { NextResponse } from "next/server";
import { db } from "@/db";
import { users, auditLogs } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import { hashPassword, requireAuth, validatePassword } from "@/lib/auth";

const cols = { id: users.id, username: users.username, role: users.role, lastLogin: users.lastLogin, createdAt: users.createdAt };

async function ownerCount() {
  const r = await db.execute(sql`SELECT count(*)::int AS n FROM users WHERE role = 'owner'`);
  return (r.rows[0] as { n: number }).n;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request, ["owner"]);
  if (!auth.ok) return auth.response;
  return NextResponse.json(await db.select(cols).from(users).orderBy(users.username));
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const body = await request.json();
    const username = String(body.username || "").trim().toLowerCase();
    const role = body.role === "owner" ? "owner" : "cashier";
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
      return NextResponse.json({ error: "Username must be 3-30 letters, numbers, dot, dash or underscore." }, { status: 400 });
    }
    const pwErr = validatePassword(body.password);
    if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });
    const dup = await db.select({ id: users.id }).from(users).where(eq(users.username, username)).limit(1);
    if (dup.length) return NextResponse.json({ error: `Username '${username}' already exists.` }, { status: 400 });

    const [created] = await db.insert(users).values({ username, passwordHash: hashPassword(body.password), role }).returning(cols);
    await db.insert(auditLogs).values({
      action: "User Created", details: `Created ${role} account '${username}'.`, performedBy: auth.session.username, role: auth.session.role,
    });
    return NextResponse.json(created);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

/** Reset a password and/or change a role */
export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const { id, password, role } = await request.json();
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!rows.length) return NextResponse.json({ error: "User not found." }, { status: 404 });
    const target = rows[0];

    const patch: { passwordHash?: string; role?: string } = {};
    if (password !== undefined && password !== "") {
      const pwErr = validatePassword(password);
      if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });
      patch.passwordHash = hashPassword(password);
    }
    if (role && role !== target.role) {
      if (target.role === "owner" && (await ownerCount()) <= 1) {
        return NextResponse.json({ error: "You cannot demote the last owner account." }, { status: 400 });
      }
      patch.role = role === "owner" ? "owner" : "cashier";
    }
    if (!Object.keys(patch).length) return NextResponse.json({ error: "Nothing to update." }, { status: 400 });

    await db.update(users).set(patch).where(eq(users.id, id));
    await db.insert(auditLogs).values({
      action: "User Updated",
      details: `Updated '${target.username}'${patch.passwordHash ? " (password reset)" : ""}${patch.role ? ` (role → ${patch.role})` : ""}.`,
      performedBy: auth.session.username, role: auth.session.role,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const id = parseInt(new URL(request.url).searchParams.get("id") || "", 10);
    const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!rows.length) return NextResponse.json({ error: "User not found." }, { status: 404 });
    if (id === auth.session.uid) return NextResponse.json({ error: "You cannot delete your own account." }, { status: 400 });
    if (rows[0].role === "owner" && (await ownerCount()) <= 1) {
      return NextResponse.json({ error: "You cannot delete the last owner account." }, { status: 400 });
    }
    await db.delete(users).where(eq(users.id, id));
    await db.insert(auditLogs).values({
      action: "User Deleted", details: `Deleted account '${rows[0].username}'.`, performedBy: auth.session.username, role: auth.session.role,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}
