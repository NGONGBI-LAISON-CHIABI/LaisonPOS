"use client";

import React, { useCallback, useEffect, useState } from "react";

interface AppUser {
  id: number;
  username: string;
  role: string;
  lastLogin: string | null;
  createdAt: string;
}

const card = "p-6 rounded-2xl border shadow-sm space-y-4 bg-[color:var(--surface)] border-[color:var(--line-2)]";
const input =
  "w-full px-3 py-2 rounded-lg border border-[color:var(--line-3)] bg-[color:var(--surface)] text-sm text-slate-900 focus:outline-none focus:border-[color:var(--brand)] focus:ring-4 focus:ring-[color:color-mix(in_srgb,var(--brand)_15%,transparent)]";
const primaryBtn =
  "px-4 py-2 rounded-lg bg-[color:var(--brand)] hover:bg-[color:var(--brand-dark)] text-white text-xs font-bold transition cursor-pointer disabled:opacity-60";

async function api(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

/** Owner-only: create cashier/owner accounts, reset passwords, remove accounts. */
export default function UsersPanel({ currentUserId }: { currentUserId: number }) {
  const [list, setList] = useState<AppUser[]>([]);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("cashier");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setList(await api("/api/users", "GET"));
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, okText: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg({ ok: true, text: okText });
      await load();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={card}>
      <div>
        <h4 className="text-sm font-bold text-[color:var(--brand-dark)] uppercase tracking-wider">Staff Accounts</h4>
        <p className="text-xs text-slate-500 mt-1">
          Create a login for each person who uses the till. Cashiers can sell and register customers; only owners see costs, profit, reports and settings.
        </p>
      </div>

      {msg && (
        <div className={`text-xs rounded-lg px-3 py-2 font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-rose-50 text-rose-700 border border-rose-200"}`}>
          {msg.text}
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[color:var(--line-2)]">
        <table className="w-full text-xs">
          <thead className="bg-[color:var(--surface-3)] text-slate-500 uppercase text-[10px] tracking-wider">
            <tr>
              <th className="text-left px-3 py-2">Username</th>
              <th className="text-left px-3 py-2">Role</th>
              <th className="text-left px-3 py-2">Last sign-in</th>
              <th className="text-right px-3 py-2">Actions</th>
            </tr>
          </thead>
          <tbody>
            {list.map((u) => (
              <tr key={u.id} className="border-t border-[color:var(--line-1)]">
                <td className="px-3 py-2 font-bold text-slate-800">
                  {u.username} {u.id === currentUserId && <span className="ml-1 text-[10px] text-slate-400">(you)</span>}
                </td>
                <td className="px-3 py-2">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.role === "owner" ? "bg-[color:var(--brand)] text-white" : "bg-amber-100 text-amber-800"}`}>
                    {u.role}
                  </span>
                </td>
                <td className="px-3 py-2 text-slate-500">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "Never"}</td>
                <td className="px-3 py-2 text-right space-x-2 whitespace-nowrap">
                  <button
                    disabled={busy}
                    className="text-[11px] font-bold text-[color:var(--brand)] hover:underline cursor-pointer"
                    onClick={() => {
                      const pw = window.prompt(`New password for "${u.username}" (min 6 characters):`);
                      if (pw) run(() => api("/api/users", "PUT", { id: u.id, password: pw }), `Password for ${u.username} was reset.`);
                    }}
                  >
                    Reset password
                  </button>
                  {u.id !== currentUserId && (
                    <button
                      disabled={busy}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      onClick={() => {
                        if (window.confirm(`Delete the account "${u.username}"? Their past sales stay in the records.`))
                          run(() => api(`/api/users?id=${u.id}`, "DELETE"), `Account ${u.username} deleted.`);
                      }}
                    >
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Username</label>
          <input className={input} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. marie" autoComplete="off" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Password</label>
          <input className={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="min 6 characters" autoComplete="new-password" />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">Role</label>
          <select className={input} value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="cashier">Cashier</option>
            <option value="owner">Owner</option>
          </select>
        </div>
        <button
          className={primaryBtn}
          disabled={busy || !username || !password}
          onClick={() =>
            run(async () => {
              await api("/api/users", "POST", { username, password, role });
              setUsername("");
              setPassword("");
            }, "Account created.")
          }
        >
          Add account
        </button>
      </div>
    </div>
  );
}

/** Any signed-in user can change their own password. */
export function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [oldPassword, setOld] = useState("");
  const [newPassword, setNew] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirm) {
      setMsg({ ok: false, text: "The new passwords do not match." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await api("/api/auth", "POST", { action: "changePassword", oldPassword, newPassword });
      setMsg({ ok: true, text: "Password changed." });
      setOld("");
      setNew("");
      setConfirm("");
      setTimeout(onClose, 900);
    } catch (err) {
      setMsg({ ok: false, text: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-[color:var(--surface)] rounded-2xl shadow-2xl p-6 space-y-3 text-slate-900">
        <h3 className="text-base font-extrabold text-[color:var(--brand-dark)]">Change my password</h3>
        {msg && (
          <div className={`text-xs rounded-lg px-3 py-2 font-semibold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{msg.text}</div>
        )}
        <input className={input} type="password" placeholder="Current password" value={oldPassword} onChange={(e) => setOld(e.target.value)} autoComplete="current-password" required />
        <input className={input} type="password" placeholder="New password (min 6 characters)" value={newPassword} onChange={(e) => setNew(e.target.value)} autoComplete="new-password" required />
        <input className={input} type="password" placeholder="Repeat new password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primaryBtn}>
            Save password
          </button>
        </div>
      </form>
    </div>
  );
}
