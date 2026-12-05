"use client";

import { useState } from "react";

interface Card { id: string; title: string; context: string; dept: string }

const DEPT_LABEL: Record<string, string> = {
  runofshow: "Run of show", clientcomms: "Client comms", creative: "Creative", budget: "Budget",
  vendors: "Vendors", boss: "Producer", comms: "Comms", show: "Show caller",
};

/** Decision cards the client answers from the Live Client Room. */
export function RoomDecisions({ token, cards: initial }: { token: string; cards: Card[] }) {
  const [cards, setCards] = useState(initial);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [note, setNote] = useState("");

  async function act(cardId: string, action: "approve" | "changes", noteText = "") {
    setBusyId(cardId);
    const res = await fetch(`/api/room/${token}/decision`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cardId, action, note: noteText }),
    }).catch(() => null);
    setBusyId(null);
    if (res?.ok) {
      setCards((cs) => cs.filter((c) => c.id !== cardId));
      setNoteFor(null);
      setNote("");
    }
  }

  if (cards.length === 0) {
    return <p className="text-sm text-dim">Nothing waiting on you right now. When the crew needs a call, it lands here.</p>;
  }

  return (
    <div className="space-y-4">
      {cards.map((c) => (
        <article key={c.id} className="panel-raised hairline rounded-xl p-4">
          <p className="text-[10px] uppercase tracking-wide text-faint mb-1">{DEPT_LABEL[c.dept] ?? c.dept}</p>
          <p className="text-sm font-semibold mb-1">{c.title}</p>
          {c.context && <p className="text-xs text-dim mb-3 line-clamp-2">{c.context}</p>}
          {noteFor === c.id ? (
            <div className="space-y-2">
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                placeholder="What should change?"
                className="w-full text-sm rounded-lg hairline bg-[var(--panel)] px-3 py-2 outline-none focus:border-[var(--accent)]"
              />
              <div className="flex gap-2">
                <button type="button" disabled={busyId === c.id} onClick={() => void act(c.id, "changes", note)}
                  className="px-3.5 py-2 rounded-lg bg-[var(--ink,var(--text))] text-[var(--bg)] text-xs font-medium disabled:opacity-50">
                  {busyId === c.id ? "Sending..." : "Send to the crew"}
                </button>
                <button type="button" onClick={() => { setNoteFor(null); setNote(""); }}
                  className="px-3 py-2 rounded-lg hairline text-xs">Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busyId === c.id} onClick={() => void act(c.id, "approve")}
                className="px-3.5 py-2 rounded-lg bg-[var(--text)] text-[var(--bg)] text-xs font-medium disabled:opacity-50">
                {busyId === c.id ? "Sending..." : "Approve"}
              </button>
              <button type="button" onClick={() => setNoteFor(c.id)}
                className="px-3.5 py-2 rounded-lg hairline text-xs hover:bg-[var(--panel)]">Ask for changes</button>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}
