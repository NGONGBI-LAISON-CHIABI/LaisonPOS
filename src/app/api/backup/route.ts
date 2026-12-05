import { NextResponse } from "next/server";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { users, categories, suppliers, customers, products, sales, salesItems, inventoryLogs, auditLogs, settings } from "@/db/schema";
import { ensureSettingsTable, readBusinessSettings } from "@/lib/settings";
import { requireAuth } from "@/lib/auth";

// Dependency order: parents first (used for restore). Reverse is used for nothing: we TRUNCATE ... CASCADE.
// [key in file, table, sql name, has a numeric id column]
const TABLES: Array<[string, PgTable, string, boolean]> = [
  ["users", users, "users", true],
  ["categories", categories, "categories", true],
  ["suppliers", suppliers, "suppliers", true],
  ["customers", customers, "customers", true],
  ["products", products, "products", true],
  ["sales", sales, "sales", true],
  ["salesItems", salesItems, "sales_items", true],
  ["inventoryLogs", inventoryLogs, "inventory_logs", true],
  ["auditLogs", auditLogs, "audit_logs", true],
  ["settings", settings, "settings", false], // business name, address, phone, logo...
];

const BACKUP_FORMAT = "louis-electronics-backup";

/** Download a complete backup of EVERY table (owner only). */
export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;

    await ensureSettingsTable();
    const data: Record<string, unknown[]> = {};
    for (const [key, table] of TABLES) {
      data[key] = await db.select().from(table);
    }
    await db.insert(auditLogs).values({
      action: "Backup Downloaded", details: "Full database backup exported.", performedBy: auth.session.username, role: auth.session.role,
    });
    const body = { format: BACKUP_FORMAT, version: 3, company: (await readBusinessSettings()).businessName, createdAt: new Date().toISOString(), data };
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    return new NextResponse(JSON.stringify(body), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="louis-electronics-backup-${stamp}.json"`,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Backup failed" }, { status: 500 });
  }
}

/** Restore a backup file, or erase business data to start fresh (owner only). All-or-nothing. */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const body = await request.json();

    /* ---- start fresh: remove products, sales, customers, suppliers, categories and logs; keep user accounts ---- */
    if (body.action === "erase") {
      if (body.confirm !== "ERASE") {
        return NextResponse.json({ error: 'Type ERASE to confirm.' }, { status: 400 });
      }
      await db.transaction(async (tx) => {
        await tx.execute(sql`TRUNCATE TABLE sales_items, sales, inventory_logs, products, customers, suppliers, categories, audit_logs RESTART IDENTITY CASCADE`);
        await tx.insert(auditLogs).values({
          action: "Business Data Erased", details: "Owner erased all products, sales, customers, suppliers, categories and logs. User accounts kept.",
          performedBy: auth.session.username, role: auth.session.role,
        });
      });
      return NextResponse.json({ success: true, message: "All business data erased. Staff accounts and your business settings (name, logo, address) were kept." });
    }

    /* ---- restore ---- */
    if (body.format !== BACKUP_FORMAT || typeof body.data !== "object" || body.data === null) {
      return NextResponse.json({ error: "This is not a Louis Electronics backup file." }, { status: 400 });
    }
    for (const [key] of TABLES) {
      if (key === "settings") continue; // older backup files do not have it: current settings are then kept
      if (!Array.isArray(body.data[key])) {
        return NextResponse.json({ error: `Backup file is incomplete: missing '${key}'.` }, { status: 400 });
      }
    }
    if (!body.data.users.some((u: { role?: string }) => u.role === "owner")) {
      return NextResponse.json({ error: "Backup contains no owner account, so restoring it would lock you out." }, { status: 400 });
    }

    const counts: Record<string, number> = {};
    await db.transaction(async (tx) => {
      await ensureSettingsTable();
      const hasSettings = Array.isArray(body.data.settings);
      await tx.execute(sql.raw(
        `TRUNCATE TABLE users, categories, suppliers, customers, products, sales, sales_items, inventory_logs, audit_logs${hasSettings ? ", settings" : ""} RESTART IDENTITY CASCADE`
      ));

      for (const [key, table, sqlName, hasId] of TABLES) {
        if (key === "settings" && !hasSettings) continue;
        const dateCols = Object.entries(getTableColumns(table)).filter(([, c]) => c.dataType === "date").map(([name]) => name);
        const rows = (body.data[key] as Record<string, unknown>[]).map((r) => {
          const copy = { ...r };
          for (const c of dateCols) if (typeof copy[c] === "string") copy[c] = new Date(copy[c] as string);
          return copy;
        });
        for (let i = 0; i < rows.length; i += 500) {
          await tx.insert(table).values(rows.slice(i, i + 500) as never);
        }
        counts[key] = rows.length;
        // keep auto-increment ids in step with restored rows
        if (hasId) await tx.execute(sql.raw(
          `SELECT setval(pg_get_serial_sequence('${sqlName}', 'id'), COALESCE((SELECT MAX(id) FROM ${sqlName}), 1), (SELECT MAX(id) FROM ${sqlName}) IS NOT NULL)`
        ));
      }
      await tx.insert(auditLogs).values({
        action: "Backup Restored", details: `Database restored from backup dated ${body.createdAt || "unknown"}.`,
        performedBy: auth.session.username, role: auth.session.role,
      });
    });

    return NextResponse.json({ success: true, counts, message: "Backup restored successfully." });
  } catch (error) {
    console.error("Restore error:", error);
    return NextResponse.json({ error: `Restore failed and nothing was changed: ${error instanceof Error ? error.message : "unknown error"}` }, { status: 500 });
  }
}
