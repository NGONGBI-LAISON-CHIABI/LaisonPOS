import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { BusinessSettings, DEFAULT_BUSINESS, FIELD_LABELS, TEXT_FIELDS, TextField } from "@/lib/business-defaults";

// Creates the table on first use, so existing installations need no manual migration step.
let ready: Promise<void> | null = null;
export function ensureSettingsTable(): Promise<void> {
  if (!ready) {
    ready = db
      .execute(sql`CREATE TABLE IF NOT EXISTS settings (key text PRIMARY KEY NOT NULL, value text NOT NULL, updated_at timestamp DEFAULT now() NOT NULL)`)
      .then(() => undefined)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

/** Public business details (never includes the logo image itself). */
export async function readBusinessSettings(): Promise<BusinessSettings> {
  await ensureSettingsTable();
  const rows = await db.select().from(settings);
  const out: BusinessSettings = { ...DEFAULT_BUSINESS };
  for (const r of rows) {
    if ((TEXT_FIELDS as readonly string[]).includes(r.key)) out[r.key as TextField] = r.value;
    if (r.key === "logo") out.logoVersion = String(r.updatedAt.getTime());
  }
  return out;
}

export async function readLogo(): Promise<{ mime: string; bytes: Buffer; version: string } | null> {
  await ensureSettingsTable();
  const rows = await db.select().from(settings).where(eq(settings.key, "logo")).limit(1);
  if (!rows.length) return null;
  const m = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(rows[0].value);
  if (!m) return null;
  return { mime: m[1], bytes: Buffer.from(m[2], "base64"), version: String(rows[0].updatedAt.getTime()) };
}

const MAX_LOGO_BYTES = 700 * 1024;

/** Returns an error message, or null if the data URL is a genuine PNG/JPEG/WebP of acceptable size. */
export function validateLogoDataUrl(value: unknown): string | null {
  if (typeof value !== "string") return "Logo must be an image.";
  const m = /^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(value);
  if (!m) return "Logo must be a PNG, JPG or WebP image.";
  const bytes = Buffer.from(m[3], "base64");
  if (bytes.length > MAX_LOGO_BYTES) return "Logo is too large (maximum about 700 KB). Try a smaller picture.";
  // Check the real file signature, not just what the browser claimed
  const isPng = bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes.length > 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  const okType = (m[2] === "png" && isPng) || (m[2] === "jpeg" && isJpeg) || (m[2] === "webp" && isWebp);
  return okType ? null : "That file is not a valid image.";
}

const LIMITS: Record<TextField, { min: number; max: number; lines?: number }> = {
  businessName: { min: 2, max: 80 },
  tagline: { min: 0, max: 80 },
  address: { min: 0, max: 200, lines: 3 },
  phone: { min: 0, max: 80 },
  email: { min: 0, max: 80 },
  locationLabel: { min: 0, max: 40 },
  productsLine: { min: 0, max: 200 },
  terminalName: { min: 1, max: 30 },
  receiptFooter: { min: 0, max: 120 },
};

/** Cleans and validates the editable text fields. Throws a user-readable Error. */
export function cleanTextFields(input: Record<string, unknown>): Partial<Record<TextField, string>> {
  const out: Partial<Record<TextField, string>> = {};
  for (const f of TEXT_FIELDS) {
    if (input[f] === undefined) continue;
    if (typeof input[f] !== "string") throw new Error(`Invalid value for ${FIELD_LABELS[f]}.`);
    let v = (input[f] as string).replace(/\r/g, "");
    v = f === "address" ? v.split("\n").map((l) => l.trim()).filter(Boolean).join("\n") : v.replace(/\s+/g, " ").trim();
    const lim = LIMITS[f];
    if (v.length < lim.min) throw new Error(f === "businessName" ? "Business name must be at least 2 characters." : `${FIELD_LABELS[f]} cannot be empty.`);
    if (v.length > lim.max) throw new Error(`${FIELD_LABELS[f]} is too long (maximum ${lim.max} characters).`);
    if (lim.lines && v.split("\n").length > lim.lines) throw new Error(`Address can have at most ${lim.lines} lines.`);
    if (f === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error("Email address does not look valid.");
    out[f] = v;
  }
  return out;
}
