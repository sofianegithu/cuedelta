"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";

export interface VendorRow { id: string; title: string; content: Record<string, unknown> | null; updated_at: string }
export interface LogRow { id: string; title: string; content: { vendor?: string; to?: string; subject?: string; at?: string }; updated_at: string }

export function VendorsView({ projectId, vendors, log, isManager, used, cap }: { projectId: string; vendors: VendorRow[]; log: LogRow[]; isManager: boolean; used: number; cap: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function check() {
    setBusy(true); setMsg("");
    const r = await fetch(`/api/projects/${projectId}/email-sync`, { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setMsg(r.ok ? (j.updated ? `${j.updated} vendor${j.updated > 1 ? "s" : ""} updated` : "No new replies") : (j.error ?? "Could not check replies"));
    setBusy(false);
    router.refresh();
  }
  const s = (v: unknown) => (v == null || v === "" ? "-" : String(v));
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-dim">Sent today: <span className="font-num">{used}</span> of <span className="font-num">{cap}</span></p>
        {isManager && (
          <button type="button" onClick={check} disabled={busy} className="ml-auto inline-flex items-center gap-2 text-sm px-3 py-1.5 rounded-lg hairline disabled:opacity-50">
            <RefreshCw size={14} className={busy ? "animate-spin" : ""} /> Check replies
          </button>
        )}
        {msg && <span role="status" className="text-xs text-faint">{msg}</span>}
      </div>

      <section>
        <h2 className="text-sm font-medium mb-3">Vendors</h2>
        {vendors.length === 0 ? (
          <p className="text-sm text-faint">No vendors yet. Ask the Vendor Liaison in the team room to check availability with a named vendor.</p>
        ) : (
          <div className="panel hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm border-collapse min-w-[640px]">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-faint">
                {["Vendor", "Status", "Availability", "Quote", "Reply (untrusted)"].map((h) => <th key={h} className="font-medium px-3 py-2">{h}</th>)}
              </tr></thead>
              <tbody>
                {vendors.map((v) => {
                  const c = v.content ?? {};
                  return (
                    <tr key={v.id} className="border-t border-[var(--border)] align-top">
                      <td className="px-3 py-2"><span className="font-medium">{v.title}</span><span className="block text-xs text-faint break-all">{s(c.email)}</span></td>
                      <td className="px-3 py-2">{s(c.status)}</td>
                      <td className="px-3 py-2">{s(c.availability)}</td>
                      <td className="px-3 py-2 font-num">{s(c.quote)}</td>
                      <td className="px-3 py-2 text-dim max-w-xs">{c.untrusted_reply_excerpt ? <span className="italic">&ldquo;{String(c.untrusted_reply_excerpt)}&rdquo;</span> : "-"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <h2 className="text-sm font-medium mb-3">Send log</h2>
        {log.length === 0 ? <p className="text-sm text-faint">Nothing sent yet.</p> : (
          <ul className="space-y-1.5">
            {log.map((l) => (
              <li key={l.id} className="text-sm flex flex-wrap gap-x-3 text-dim">
                <span className="font-num text-faint">{l.content.at ? new Date(l.content.at).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : ""}</span>
                <span>{l.content.vendor}</span><span className="break-all">{l.content.to}</span><span>{l.content.subject}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
