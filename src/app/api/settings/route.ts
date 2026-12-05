import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { auditLogs, settings } from "@/db/schema";
import { requireAuth } from "@/lib/auth";
import { cleanTextFields, ensureSettingsTable, readBusinessSettings, validateLogoDataUrl } from "@/lib/settings";
import { DEFAULT_BUSINESS, FIELD_LABELS, TextField } from "@/lib/business-defaults";

export const dynamic = "force-dynamic";

/** Public: the login screen needs the shop name and logo before anyone signs in. Nothing sensitive here. */
export async function GET() {
  try {
    return NextResponse.json(await readBusinessSettings());
  } catch (error) {
    console.error("Settings read error:", error);
    return NextResponse.json(DEFAULT_BUSINESS); // never block the login screen
  }
}

/** Owner only: change details, upload a logo ({ logo: "data:image/png;base64,..." }) or { removeLogo: true }. */
export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ["owner"]);
    if (!auth.ok) return auth.response;
    const body = await request.json();
    await ensureSettingsTable();

    let fields: Partial<Record<TextField, string>>;
    try {
      fields = cleanTextFields(body);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 400 });
    }

    const wantsLogo = body.logo !== undefined;
    if (wantsLogo) {
      const err = validateLogoDataUrl(body.logo);
      if (err) return NextResponse.json({ error: err }, { status: 400 });
    }

    const before = await readBusinessSettings();
    const changed: string[] = [];

    await db.transaction(async (tx) => {
      for (const [key, value] of Object.entries(fields)) {
        if (before[key as TextField] === value) continue;
        // An empty optional value means "use the default", so the row is removed
        if (value === "") await tx.delete(settings).where(sql`${settings.key} = ${key}`);
        else
          await tx
            .insert(settings)
            .values({ key, value: value as string })
            .onConflictDoUpdate({ target: settings.key, set: { value: value as string, updatedAt: new Date() } });
        changed.push(FIELD_LABELS[key as TextField]);
      }
      if (wantsLogo) {
        await tx
          .insert(settings)
          .values({ key: "logo", value: body.logo })
          .onConflictDoUpdate({ target: settings.key, set: { value: body.logo, updatedAt: new Date() } });
        changed.push("Logo");
      } else if (body.removeLogo === true && before.logoVersion) {
        await tx.delete(settings).where(sql`${settings.key} = 'logo'`);
        changed.push("Logo (reset to default)");
      }
      if (changed.length) {
        await tx.insert(auditLogs).values({
          action: "Business Settings Updated",
          details: `Changed: ${changed.join(", ")}.`,
          performedBy: auth.session.username,
          role: auth.session.role,
        });
      }
    });

    return NextResponse.json(await readBusinessSettings());
  } catch (error) {
    console.error("Settings save error:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not save settings." }, { status: 500 });
  }
}
