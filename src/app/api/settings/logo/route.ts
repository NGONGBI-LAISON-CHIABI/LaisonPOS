import { readLogo } from "@/lib/settings";

export const dynamic = "force-dynamic";

/** Public: serves the custom logo image (the browser caches it by the ?v= version in the URL). */
export async function GET() {
  try {
    const logo = await readLogo();
    if (!logo) return new Response(null, { status: 307, headers: { Location: "/logo.png" } });
    return new Response(new Uint8Array(logo.bytes), {
      headers: {
        "Content-Type": logo.mime,
        "Cache-Control": "public, max-age=31536000, immutable", // safe: URL changes with ?v=
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self' data:",
      },
    });
  } catch {
    return new Response("Logo unavailable", { status: 500 });
  }
}
