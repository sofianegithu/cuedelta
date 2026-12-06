"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Link2, Star, X } from "lucide-react";

interface Item { id: string; type: string; title: string }

/** Share link + deliverable marking for the project output page. */
export function OutputClient({ projectId, canManage, deliverables: initialDeliverables, candidates: initialCandidates }: {
  projectId: string; canManage: boolean; deliverables: Item[]; candidates: Item[];
}) {
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deliverables, setDeliverables] = useState(initialDeliverables);
  const [candidates, setCandidates] = useState(initialCandidates);

  useEffect(() => {
    void fetch(`/api/projects/${projectId}/share`).then((r) => r.json()).then((j: { url?: string | null }) => { if (j.url) setShareUrl(j.url); }).catch(() => {});
  }, [projectId]);

  async function makeLink() {
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${projectId}/share`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) setNotice(j.error ?? "Could not create the share link.");
      else setShareUrl(j.url as string);
    } catch {
      setNotice("Could not create the share link.");
    }
    setBusy(false);
  }

  async function revoke() {
    setBusy(true);
    const res = await fetch(`/api/projects/${projectId}/share`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setShareUrl(null);
      setNotice("Share link revoked. Old links no longer open.");
    } else setNotice("Could not revoke the link. Try again.");
  }

  async function mark(item: Item, on: boolean) {
    const res = await fetch(`/api/projects/${projectId}/deliverables`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ itemId: item.id, deliverable: on }),
    }).catch(() => null);
    if (!res?.ok) {
      setNotice("Could not update that. Try again.");
      return;
    }
    if (on) {
      setCandidates((c) => c.filter((x) => x.id !== item.id));
      setDeliverables((d) => [item, ...d]);
    } else {
      setDeliverables((d) => d.filter((x) => x.id !== item.id));
      if (item.type === "feedback" || item.type === "note") setCandidates((c) => [item, ...c].slice(0, 8));
    }
  }

  return (
    <>
      <section className="panel p-5 space-y-3">
        <h2 className="text-sm font-medium">Client link</h2>
        {shareUrl ? (
          <div className="space-y-2.5">
            <p className="text-xs break-all text-dim select-all">{shareUrl}</p>
            <p className="text-xs break-all text-dim select-all">{shareUrl.replace("/share/", "/room/")}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => { void navigator.clipboard.writeText(shareUrl).then(() => setNotice("Link copied.")); }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg hairline text-xs hover:bg-[var(--panel-raised)]">
                <Copy size={12} aria-hidden /> Copy
              </button>
              {canManage && (
                <button type="button" disabled={busy} onClick={() => void revoke()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg hairline text-xs text-[var(--danger)] hover:bg-[var(--panel-raised)]">
                  <X size={12} aria-hidden /> Revoke
                </button>
              )}
              <button type="button" onClick={() => setShareUrl(null)} className="px-2.5 py-2 rounded-lg text-xs text-dim hover:bg-[var(--panel-raised)]">Hide</button>
            </div>
          </div>
        ) : (
          <button type="button" disabled={busy} onClick={() => void makeLink()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl hairline text-sm hover:bg-[var(--panel-raised)]">
            <Link2 size={14} aria-hidden /> {busy ? "Creating..." : "Create a read-only client link"}
          </button>
        )}
        <p className="text-[11px] text-faint">First link: the proposal (read-only). Second link: the live client room, where the client approves decisions. Both hide internal notes, costs and credits. Links last 30 days; revoke kills them instantly.</p>
      </section>

      <section className="panel p-5 space-y-3" id="deliverables">
        <h2 className="text-sm font-medium">Deliverables</h2>
        {deliverables.length === 0 && <p className="text-sm text-dim">Nothing marked yet. Star the drafts below that are ready for the client.</p>}
        <ul className="space-y-2">
          {deliverables.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-3 panel-raised hairline rounded-lg px-3 py-2.5">
              <span className="text-sm leading-snug"><Star size={11} className="inline mr-1.5 text-[var(--accent)]" aria-hidden />{m.title}</span>
              {canManage && (
                <button type="button" onClick={() => void mark(m, false)} aria-label="Unmark deliverable"
                  className="shrink-0 text-[11px] text-dim hover:text-[var(--text)] px-2 py-1">Unmark</button>
              )}
            </li>
          ))}
        </ul>
        {canManage && candidates.length > 0 && (
          <div className="pt-2 border-t border-[var(--border)]">
            <p className="text-[11px] uppercase tracking-wide text-faint mb-2">Drafts you can mark</p>
            <ul className="space-y-1.5">
              {candidates.map((m) => (
                <li key={m.id} className="flex items-start justify-between gap-3 text-sm">
                  <span className="leading-snug text-dim">{m.title}</span>
                  <button type="button" onClick={() => void mark(m, true)}
                    className="shrink-0 inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded-lg hairline hover:bg-[var(--panel-raised)]">
                    <Check size={11} aria-hidden /> Mark
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      {notice && <p role="status" className="text-xs text-dim px-1">{notice}</p>}
    </>
  );
}
