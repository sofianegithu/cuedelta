"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function CapEditor({ projectId, cap }: { projectId: string; cap: number | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(cap != null ? String(cap) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true); setError(null);
    const res = await fetch(`/api/projects/${projectId}/cap`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ creditCap: value.trim() || null }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(j.error ?? "Could not save"); return; }
    setOpen(false); router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition" aria-label="Edit credit cap">
        {cap != null ? `Cap ${cap} cr` : "No cap"}
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 flex-wrap">
      <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" placeholder="No cap" aria-label="Credit cap" className="w-24 px-2 py-1.5 rounded-lg hairline bg-transparent text-sm" />
      <button type="button" disabled={busy} onClick={() => void save()} className="px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-sm disabled:opacity-50">Save</button>
      <button type="button" onClick={() => { setOpen(false); setError(null); }} className="px-2 py-1.5 text-sm text-dim">Cancel</button>
      {error && <span role="alert" className="text-xs text-[var(--danger)] w-full">{error}</span>}
    </span>
  );
}
