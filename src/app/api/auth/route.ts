import { NextResponse } from "next/server";
import { db } from "@/db";
import { users, auditLogs } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import {
  applySessionCookie, clearSessionCookie, clearFailures, createSessionToken, hashPassword,
  recordFailure, requireAuth, throttleStatus, validatePassword, verifyPassword,
} from "@/lib/auth";

const publicUser = (u: { id: number; username: string; role: string; lastLogin: Date | null }) => ({
  id: u.id, username: u.username, role: u.role, lastLogin: u.lastLogin,
});

async function userCount(): Promise<number> {
  const r = await db.execute(sql`SELECT count(*)::int AS n FROM users`);
  return (r.rows[0] as { n: number }).n;
}

/** Who am I? Also tells the login screen whether first-time setup is needed. */
export async function GET(request: Request) {
  try {
    const needsSetup = (await userCount()) === 0;
    const auth = await requireAuth(request);
    if (!auth.ok) return NextResponse.json({ user: null, needsSetup });
    const rows = await db.select().from(users).where(eq(users.id, auth.session.uid)).limit(1);
    return NextResponse.json({ user: rows[0] ? publicUser(rows[0]) : null, needsSetup: false });
  } catch (error) {
    console.error("Auth GET error:", error);
    return NextResponse.json({ error: "Could not reach the database. Is PostgreSQL running?" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { action } = body;
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const ip = request.headers.get("x-forwarded-for") || "local";

    /* ---------- first-time setup: create the owner account ---------- */
    if (action === "setup") {
      if ((await userCount()) > 0) {
        return NextResponse.json({ error: "Setup is already complete." }, { status: 400 });
      }
      if (!/^[a-z0-9._-]{3,30}$/.test(username)) {
        return NextResponse.json({ error: "Username must be 3-30 letters, numbers, dot, dash or underscore." }, { status: 400 });
      }
      const pwErr = validatePassword(password);
      if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });

      const [owner] = await db.insert(users).values({
        username, passwordHash: hashPassword(password), role: "owner", lastLogin: new Date(),
      }).returning();
      await db.insert(auditLogs).values({
        action: "System Setup", details: `Owner account '${username}' created.`, performedBy: username, role: "owner",
      });
      const res = NextResponse.json({ success: true, user: publicUser(owner) });
      applySessionCookie(res, createSessionToken(owner));
      return res;
    }

    /* ---------- login ---------- */
    if (action === "login") {
      if (!username || !password) {
        return NextResponse.json({ error: "Username and password are required" }, { status: 400 });
      }
      const key = `${ip}|${username}`;
      const wait = throttleStatus(key);
      if (wait > 0) {
        return NextResponse.json({ error: `Too many failed attempts. Try again in ${Math.ceil(wait / 60)} minute(s).` }, { status: 429 });
      }

      const found = await db.select().from(users).where(eq(users.username, username)).limit(1);
      const check = found.length ? verifyPassword(password, found[0].passwordHash) : { ok: false, legacy: false };
      if (!found.length || !check.ok) {
        recordFailure(key);
        return NextResponse.json({ error: "Invalid username or password" }, { status: 401 });
      }
      clearFailures(key);
      const user = found[0];

      // Upgrade old plain-text passwords to a secure hash on first successful login
      const patch: { lastLogin: Date; passwordHash?: string } = { lastLogin: new Date() };
      if (check.legacy) patch.passwordHash = hashPassword(password);
      await db.update(users).set(patch).where(eq(users.id, user.id));

      await db.insert(auditLogs).values({
        action: "User Login", details: `User ${user.username} signed in as ${user.role}.`, performedBy: user.username, role: user.role,
      });

      const res = NextResponse.json({ success: true, user: publicUser(user), mustChangePassword: check.legacy });
      applySessionCookie(res, createSessionToken(user));
      return res;
    }

    /* ---------- logout ---------- */
    if (action === "logout") {
      const auth = await requireAuth(request);
      if (auth.ok) {
        await db.insert(auditLogs).values({
          action: "User Logout", details: `User ${auth.session.username} signed out.`, performedBy: auth.session.username, role: auth.session.role,
        });
      }
      const res = NextResponse.json({ success: true });
      clearSessionCookie(res);
      return res;
    }

    /* ---------- change my own password ---------- */
    if (action === "changePassword") {
      const auth = await requireAuth(request);
      if (!auth.ok) return auth.response;
      const pwErr = validatePassword(body.newPassword);
      if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });
      const rows = await db.select().from(users).where(eq(users.id, auth.session.uid)).limit(1);
      if (!rows.length || !verifyPassword(String(body.oldPassword || ""), rows[0].passwordHash).ok) {
        return NextResponse.json({ error: "Current password is incorrect." }, { status: 400 });
      }
      await db.update(users).set({ passwordHash: hashPassword(body.newPassword) }).where(eq(users.id, rows[0].id));
      await db.insert(auditLogs).values({
        action: "Password Changed", details: `${rows[0].username} changed their own password.`, performedBy: rows[0].username, role: rows[0].role,
      });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    console.error("Auth API Error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Internal Server Error" }, { status: 500 });
  }
}
