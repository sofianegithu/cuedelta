"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Cue = { t: string; title: string; owner: string; was?: string };

export function CopyNote({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className="mt-1 text-xs underline text-dim hover:text-[var(--text)]"
      onClick={() => { void navigator.clipboard.writeText(text).then(() => setDone(true)); }}>
      {done ? "Copied" : "Copy note"}
    </button>
  );
}

export function BibleControls({ projectId, cues, hasCues }: { projectId: string; cues: Cue[]; hasCues: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [index, setIndex] = useState(0);
  const [time, setTime] = useState("");
  const [mode, setMode] = useState<"following" | "single">("following");
  const [cause, setCause] = useState("");
  const [addTime, setAddTime] = useState("");
  const [addTitle, setAddTitle] = useState("");

  async function call(payload: Record<string, unknown>) {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`/api/projects/${projectId}/bible`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !j.ok) { setErr(j.error ?? "Could not save."); return; }
      router.refresh();
    } catch { setErr("Could not save."); } finally { setBusy(false); }
  }

  const input = "rounded-lg hairline bg-transparent px-2.5 py-1.5 text-sm w-full";
  return (
    <div className="mt-6 space-y-5 border-t border-[var(--line,rgba(0,0,0,0.08))] pt-5">
      {hasCues && (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void call({ action: "shift", index, time, mode, cause }); }}>
          <p className="text-sm font-semibold">Move a cue</p>
          <select className={input} value={index} onChange={(e) => setIndex(Number(e.target.value))} aria-label="Cue">
            {cues.map((c, i) => <option key={`${c.t}-${c.title}`} value={i}>{c.t} {c.title}</option>)}
          </select>
          <div className="flex gap-2">
            <input className={input} placeholder="New time, 18:30" value={time} onChange={(e) => setTime(e.target.value)} aria-label="New time" />
            <select className={input} value={mode} onChange={(e) => setMode(e.target.value as "following" | "single")} aria-label="Scope">
              <option value="following">This and later cues</option>
              <option value="single">This cue only</option>
            </select>
          </div>
          <input className={input} placeholder="What changed (optional), e.g. Venue moved doors" value={cause} onChange={(e) => setCause(e.target.value)} aria-label="What changed" />
          <button type="submit" disabled={busy} className="rounded-full bg-neutral-900 text-white text-sm px-4 py-1.5 disabled:opacity-50">Apply change</button>
        </form>
      )}
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void call({ action: "add", time: addTime, title: addTitle }).then(() => { setAddTime(""); setAddTitle(""); }); }}>
        <p className="text-sm font-semibold">Add a cue</p>
        <div className="flex gap-2">
          <input className={`${input} max-w-[6rem]`} placeholder="18:30" value={addTime} onChange={(e) => setAddTime(e.target.value)} aria-label="Time" />
          <input className={input} placeholder="Doors open" value={addTitle} onChange={(e) => setAddTitle(e.target.value)} aria-label="Cue name" />
          <button type="submit" disabled={busy} className="rounded-full hairline text-sm px-4 py-1.5 shrink-0 disabled:opacity-50">Add</button>
        </div>
      </form>
      <div className="flex gap-4 text-xs">
        {!hasCues && <button type="button" disabled={busy} onClick={() => void call({ action: "seed" })} className="underline text-dim hover:text-[var(--text)]">Build from the run of show</button>}
        {hasCues && <button type="button" disabled={busy} onClick={() => void call({ action: "reset" })} className="underline text-dim hover:text-[var(--text)]">Start over</button>}
      </div>
      {err && <p className="text-xs text-red-700" role="alert">{err}</p>}
    </div>
  );
}
