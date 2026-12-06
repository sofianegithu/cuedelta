"use client";

import { useState } from "react";

export function PackApprove({ projectId, version, approvedCurrent, missing = [] }: { projectId: string; version: number; approvedCurrent: boolean; missing?: string[] }) {
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">(approvedCurrent ? "done" : "idle");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  async function approve() {
    setState("sending");
    try {
      const res = await fetch(`/api/projects/${projectId}/pack-approve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version }) });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; shareUrl?: string; error?: string };
      if (!res.ok || !j.ok) { setNotice(j.error ?? "Could not approve."); setState("error"); return; }
      setShareUrl(j.shareUrl ?? null);
      setState("done");
    } catch { setNotice("Could not approve."); setState("error"); }
  }

  if (state === "done") {
    return (
      <div className="mt-3">
        <p className="text-sm text-emerald-700 font-medium">v{version} approved.</p>
        {shareUrl ? (
          <>
            <p className="text-xs break-all text-dim select-all mt-2">{shareUrl}</p>
            <p className="text-xs break-all text-dim select-all mt-1">{shareUrl.replace("/share/", "/room/")}</p>
            <button type="button" onClick={() => { void navigator.clipboard.writeText(shareUrl).then(() => setNotice("Copied.")); }} className="mt-2 text-xs underline text-dim hover:text-[var(--text)]">Copy proposal link</button>
          </>
        ) : (
          <p className="text-xs text-dim mt-2">Client link is on the Output page.</p>
        )}
        {notice && <p className="text-xs text-dim mt-1">{notice}</p>}
      </div>
    );
  }

  return (
    <div className="mt-3">
      <button type="button" onClick={approve} disabled={state === "sending" || missing.length > 0} className="rounded-full bg-neutral-900 text-white text-sm font-medium px-5 h-9 hover:bg-neutral-700 transition disabled:opacity-60">
        {state === "sending" ? "Approving..." : "Approve and send to client"}
      </button>
      {missing.length > 0 && <p className="text-xs text-dim mt-2">Not ready to send: the pack still needs {missing.join(", ")}.</p>}
      {notice && <p className="text-xs text-red-700 mt-2">{notice}</p>}
    </div>
  );
}
