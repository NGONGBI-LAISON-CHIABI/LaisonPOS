import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";

export type Role = "owner" | "cashier";
export interface Session {
  uid: number;
  username: string;
  role: Role;
  exp: number;
}

export const SESSION_COOKIE = "les_session";
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours (one shift)

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 16) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET (16+ chars) must be set in .env for production.");
  }
  return "dev-only-insecure-secret-change-me";
}

/* ---------- passwords ---------- */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): { ok: boolean; legacy: boolean } {
  if (stored.startsWith("scrypt$")) {
    const [, saltHex, hashHex] = stored.split("$");
    const expected = Buffer.from(hashHex, "hex");
    const actual = scryptSync(password, Buffer.from(saltHex, "hex"), expected.length);
    return { ok: timingSafeEqual(expected, actual), legacy: false };
  }
  // Legacy plain-text rows from the old demo seed: accept once, caller re-hashes.
  const a = Buffer.from(password);
  const b = Buffer.from(stored);
  return { ok: a.length === b.length && timingSafeEqual(a, b), legacy: true };
}

/* ---------- signed session cookie ---------- */
function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(user: { id: number; username: string; role: string }): string {
  const session: Session = {
    uid: user.id,
    username: user.username,
    role: user.role as Role,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function applySessionCookie(res: NextResponse, token: string) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "true",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

function parseToken(token: string | null): Session | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    return s.exp > Date.now() ? s : null;
  } catch {
    return null;
  }
}

/** Reads the cookie AND re-checks the user still exists with the same role. */
export async function requireAuth(
  request: Request,
  roles: Role[] = ["owner", "cashier"]
): Promise<{ ok: true; session: Session } | { ok: false; response: NextResponse }> {
  const parsed = parseToken(readCookie(request, SESSION_COOKIE));
  if (!parsed) {
    return { ok: false, response: NextResponse.json({ error: "Not signed in. Please log in again." }, { status: 401 }) };
  }
  const rows = await db.select({ id: users.id, username: users.username, role: users.role }).from(users).where(eq(users.id, parsed.uid)).limit(1);
  if (rows.length === 0) {
    return { ok: false, response: NextResponse.json({ error: "Account no longer exists." }, { status: 401 }) };
  }
  const session: Session = { ...parsed, username: rows[0].username, role: rows[0].role as Role };
  if (!roles.includes(session.role)) {
    return { ok: false, response: NextResponse.json({ error: "Access denied: this action requires the Owner role." }, { status: 403 }) };
  }
  return { ok: true, session };
}

/* ---------- login throttling (per username+IP, in memory) ---------- */
const attempts = new Map<string, { count: number; lockedUntil: number }>();
const MAX_FAILS = 5;
const LOCK_MS = 5 * 60 * 1000;

export function throttleStatus(key: string): number {
  const a = attempts.get(key);
  return a && a.lockedUntil > Date.now() ? Math.ceil((a.lockedUntil - Date.now()) / 1000) : 0;
}
export function recordFailure(key: string) {
  const a = attempts.get(key) || { count: 0, lockedUntil: 0 };
  a.count += 1;
  if (a.count >= MAX_FAILS) {
    a.lockedUntil = Date.now() + LOCK_MS;
    a.count = 0;
  }
  attempts.set(key, a);
}
export function clearFailures(key: string) {
  attempts.delete(key);
}

export function validatePassword(pw: unknown): string | null {
  if (typeof pw !== "string" || pw.length < 6) return "Password must be at least 6 characters.";
  return null;
}
