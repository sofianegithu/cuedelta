"use client";

import { useState, useEffect } from "react";
import { Mail, Check } from "lucide-react";
import { draftHash } from "@/lib/vendor-desk";

type Draft = { vendor: string; to: string; subject: string; body: string; draftId?: string };

/** Approval card for a vendor email: shows the exact recipient and words. Only a manager can approve; only the stored text sends. */
export function EmailDraftCard({ block, projectId, canDecide }: { block: Draft; projectId: string; canDecide: boolean }) {
  const [d, setD] = useState(block);
  const [state, setState] = useState<"idle" | "editing" | "busy" | "sent" | "dismissed">("idle");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!block.draftId) return;
    fetch(`/api/projects/${projectId}/email/${block.draftId}`).then((r) => (r.ok ? r.json() : null)).then((j) => {
      if (!j) return;
      if (j.status === "sent") setState("sent");
      else if (j.status === "dismissed") setState("dismissed");
      else if (j.status === "pending") setD((x) => ({ ...x, to: j.to, subject: j.subject, body: j.body }));
    }).catch(() => {});
  }, [block.draftId, projectId]);

  async function call(payload: Record<string, unknown>) {
    const r = await fetch(`/api/projects/${projectId}/email/${d.draftId}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json().catch(() => ({}));
    return { ok: r.ok, j };
  }
  async function send() {
    setState("busy"); setErr("");
    const hash = await draftHash(d.to, d.subject, d.body);
    const { ok, j } = await call({ action: "send", hash });
    if (ok) setState("sent"); else { setErr(j.error ?? "Could not send."); setState("idle"); }
  }
  async function saveEdit() {
    setState("busy"); setErr("");
    const { ok, j } = await call({ action: "edit", to: d.to, subject: d.subject, body: d.body });
    if (ok) setState("idle"); else { setErr(j.error ?? "Could not save."); setState("editing"); }
  }
  async function dismiss() {
    setState("busy");
    const { ok, j } = await call({ action: "dismiss" });
    if (ok) setState("dismissed"); else { setErr(j.error ?? "Could not dismiss."); setState("idle"); }
  }

  const field = "w-full rounded-lg hairline bg-transparent px-2.5 py-1.5 text-sm";
  return (
    <div className="panel-raised hairline rounded-xl p-3 mt-2 max-w-lg">
      <div className="flex items-center gap-2 mb-2">
        <Mail size={15} className="text-[var(--accent)]" aria-hidden />
        <p className="text-sm font-medium">Email to {d.vendor}</p>
        {state === "sent" && <span className="ml-auto text-xs text-[var(--ok)] flex items-center gap-1"><Check size={13} /> Sent</span>}
        {state === "dismissed" && <span className="ml-auto text-xs text-faint">Dismissed</span>}
      </div>
      {state === "editing" ? (
        <div className="space-y-2">
          <input aria-label="To" className={field} value={d.to} onChange={(e) => setD({ ...d, to: e.target.value })} />
          <input aria-label="Subject" className={field} value={d.subject} onChange={(e) => setD({ ...d, subject: e.target.value })} />
          <textarea aria-label="Message" rows={8} className={field} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} />
        </div>
      ) : (
        <dl className="text-sm space-y-1.5">
          <div className="flex gap-2"><dt className="text-faint w-14 shrink-0">To</dt><dd className="font-medium break-all">{d.to}</dd></div>
          <div className="flex gap-2"><dt className="text-faint w-14 shrink-0">Subject</dt><dd>{d.subject}</dd></div>
          <div className="border-t border-[var(--border)] pt-2 whitespace-pre-wrap text-dim">{d.body}</div>
        </dl>
      )}
      {err && <p role="alert" className="text-xs text-[var(--warn)] mt-2">{err}</p>}
      {(state === "idle" || state === "editing" || state === "busy") && (
        canDecide && d.draftId ? (
          <div className="flex flex-wrap gap-2 mt-3">
            {state === "editing" ? (
              <button type="button" onClick={saveEdit} className="btn-primary text-sm px-3 py-1.5 rounded-lg">Save changes</button>
            ) : (
              <button type="button" disabled={state === "busy"} onClick={send} className="btn-primary text-sm px-3 py-1.5 rounded-lg disabled:opacity-50">Approve and send</button>
            )}
            {state !== "editing" && <button type="button" onClick={() => setState("editing")} className="text-sm px-3 py-1.5 rounded-lg hairline text-dim">Edit</button>}
            <button type="button" disabled={state === "busy"} onClick={dismiss} className="text-sm px-3 py-1.5 rounded-lg hairline text-dim">Dismiss</button>
          </div>
        ) : (
          <p className="text-xs text-faint mt-3">A manager approves this email before it sends.</p>
        )
      )}
    </div>
  );
}
