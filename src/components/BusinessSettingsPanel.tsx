"use client";

import React, { useEffect, useRef, useState } from "react";
import { BusinessSettings, TEXT_FIELDS, TextField, logoSrc } from "@/lib/business-defaults";

const card = "p-6 rounded-2xl border shadow-sm space-y-5 bg-[color:var(--surface)] border-[color:var(--line-2)]";
const input =
  "w-full px-3 py-2 rounded-lg border border-[color:var(--line-3)] bg-[color:var(--surface)] text-sm text-slate-900 focus:outline-none focus:border-[color:var(--brand)] focus:ring-4 focus:ring-[color:color-mix(in_srgb,var(--brand)_15%,transparent)]";
const label = "block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1";
const primaryBtn =
  "px-5 py-2 rounded-lg bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed";
const ghostBtn =
  "px-4 py-2 rounded-lg border border-[color:var(--line-3)] bg-[color:var(--surface-2)] hover:bg-[color:var(--surface-3)] text-xs font-bold text-slate-700 transition cursor-pointer disabled:opacity-50";

const readAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("That image could not be read."));
    r.readAsDataURL(file);
  });

/** Shrinks the chosen picture in the browser so even a big phone photo uploads quickly. */
async function fileToLogoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Please choose a PNG, JPG or WebP image.");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("That image could not be read."));
      i.src = url;
    });
    const max = 600;
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      // No image processing available: a small file can still be sent as it is
      if (file.size <= 600_000) return await readAsDataUrl(file);
      throw new Error("Your browser cannot shrink images. Please choose a smaller picture (under 600 KB).");
    }
    ctx.drawImage(img, 0, 0, w, h);
    // Keep transparency for PNG/WebP logos; photos (JPG) stay JPG
    let out = canvas.toDataURL(file.type === "image/jpeg" ? "image/jpeg" : "image/png", 0.9);
    if (out.length > 650_000) {
      // Too heavy as PNG: fall back to JPG on a white background
      const c2 = document.createElement("canvas");
      c2.width = w;
      c2.height = h;
      const x2 = c2.getContext("2d")!;
      x2.fillStyle = "#ffffff";
      x2.fillRect(0, 0, w, h);
      x2.drawImage(img, 0, 0, w, h);
      out = c2.toDataURL("image/jpeg", 0.85);
    }
    if (out.length > 900_000) throw new Error("This image is too large. Try a smaller picture.");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

type Draft = Record<TextField, string>;
const toDraft = (b: BusinessSettings): Draft =>
  Object.fromEntries(TEXT_FIELDS.map((f) => [f, b[f]])) as Draft;

/** Owner-only editor. Saving updates the whole app (login screen, sidebar, receipts, browser tab) at once. */
export default function BusinessSettingsPanel({
  biz,
  onSaved,
}: {
  biz: BusinessSettings;
  onSaved: (next: BusinessSettings) => void;
}) {
  const [draft, setDraft] = useState<Draft>(toDraft(biz));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // If the settings change elsewhere (logo upload, restore), refresh the form
  useEffect(() => {
    setDraft(toDraft(biz));
  }, [biz]);

  const dirty = TEXT_FIELDS.some((f) => draft[f] !== biz[f]);

  const send = async (payload: Record<string, unknown>, okText: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Could not save (${res.status})`);
      onSaved(data as BusinessSettings);
      setMsg({ ok: true, text: okText });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const onPickLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToLogoDataUrl(file);
      await send({ logo: dataUrl }, "Logo updated everywhere.");
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    }
  };

  const set = (f: TextField) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const value = e.target.value; // read it now: React may reset the field before a delayed update runs
    setDraft((d) => ({ ...d, [f]: value }));
  };

  return (
    <div className={card}>
      <div>
        <h4 className="text-sm font-bold text-[color:var(--brand-dark)] uppercase tracking-wider">Business Profile</h4>
        <p className="text-xs text-slate-500 mt-1">
          Change your shop details here and they update everywhere at once: the login screen, sidebar, browser tab and every printed receipt.
        </p>
      </div>

      {msg && (
        <div
          role="status"
          className={`text-xs rounded-lg px-3 py-2 font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}
        >
          {msg.text}
        </div>
      )}

      {/* Logo */}
      <div className="flex items-center gap-4 pb-4 border-b border-[color:var(--line-1)]">
        <div className="w-24 h-24 rounded-xl bg-white ring-1 ring-[color:var(--line-3)] p-1.5 flex items-center justify-center flex-shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc(biz)} alt="Current logo" className="w-full h-full object-contain" draggable={false} />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-bold text-slate-700">Logo</p>
          <p className="text-[11px] text-slate-500">PNG, JPG or WebP. A square picture on a white or transparent background looks best. Big pictures are shrunk automatically.</p>
          <div className="flex flex-wrap gap-2">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onPickLogo} aria-label="Choose logo file" />
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => fileRef.current?.click()}>
              Upload new logo
            </button>
            {biz.logoVersion && (
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => send({ removeLogo: true }, "Logo reset to the default.")}>
                Use default logo
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Details */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft, "Saved. Everything has been updated.");
        }}
        className="space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="bs-name" className={label}>Business name</label>
            <input id="bs-name" className={input} value={draft.businessName} onChange={set("businessName")} maxLength={80} required />
          </div>
          <div>
            <label htmlFor="bs-tagline" className={label}>Tagline (shown under the logo)</label>
            <input id="bs-tagline" className={input} value={draft.tagline} onChange={set("tagline")} maxLength={80} />
          </div>
          <div>
            <label htmlFor="bs-address" className={label}>Address (one line per row, up to 3)</label>
            <textarea id="bs-address" className={input} rows={3} value={draft.address} onChange={set("address")} maxLength={200} />
          </div>
          <div className="space-y-4">
            <div>
              <label htmlFor="bs-phone" className={label}>Contact phone</label>
              <input id="bs-phone" className={input} value={draft.phone} onChange={set("phone")} maxLength={80} placeholder="+237 ..." />
            </div>
            <div>
              <label htmlFor="bs-email" className={label}>Email (optional)</label>
              <input id="bs-email" type="email" className={input} value={draft.email} onChange={set("email")} maxLength={80} placeholder="shop@example.com" />
            </div>
          </div>
          <div>
            <label htmlFor="bs-loc" className={label}>Location label (login screen)</label>
            <input id="bs-loc" className={input} value={draft.locationLabel} onChange={set("locationLabel")} maxLength={40} placeholder="Town · Country" />
          </div>
          <div>
            <label htmlFor="bs-term" className={label}>Terminal name</label>
            <input id="bs-term" className={input} value={draft.terminalName} onChange={set("terminalName")} maxLength={30} required />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="bs-products" className={label}>What you sell (separate with commas)</label>
            <input
              id="bs-products"
              className={input}
              value={draft.productsLine}
              onChange={set("productsLine")}
              maxLength={200}
              placeholder="Electronics, Cement, Rods, ..."
            />
            <p className="text-[11px] text-slate-400 mt-1">Used for the scrolling bar and welcome text on the login screen, and on receipts.</p>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="bs-foot" className={label}>Receipt thank-you message (optional)</label>
            <input
              id="bs-foot"
              className={input}
              value={draft.receiptFooter}
              onChange={set("receiptFooter")}
              maxLength={120}
              placeholder={`Thank you for choosing ${draft.businessName || "your business"}.`}
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-slate-500">
            Currency is fixed to <strong>Central African CFA franc (XAF)</strong>.
          </p>
          <div className="flex gap-2">
            {dirty && (
              <button type="button" className={ghostBtn} disabled={busy} onClick={() => setDraft(toDraft(biz))}>
                Undo changes
              </button>
            )}
            <button type="submit" className={primaryBtn} disabled={busy || !dirty}>
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
