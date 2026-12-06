"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { isBlockedPath, isCandidatePath, planImport, redactSecrets } from "@/lib/import-agents.js";
import { DEPARTMENT_META } from "@/lib/agents/starter-library";

type Plan = ReturnType<typeof planImport>;
const MAX_FILES = 200;
const MAX_BYTES = 200_000;

export function ImportClient({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [picked, setPicked] = useState<Record<number, boolean>>({});
  const [notOpened, setNotOpened] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function onFiles(list: FileList | null) {
    if (!list) return;
    setMsg(""); setPlan(null);
    const files = Array.from(list);
    const skippedEarly: { path: string; reason: string }[] = [];
    const read: { path: string; text: string }[] = [];
    let blocked = 0;
    for (const f of files) {
      const path = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name;
      // Blocked and unrelated files are never opened.
      if (isBlockedPath(path)) { blocked++; skippedEarly.push({ path, reason: "Skipped: looks like a secrets or credentials file. Not opened." }); continue; }
      if (!isCandidatePath(path)) continue;
      if (read.length >= MAX_FILES) break;
      if (f.size > MAX_BYTES) { skippedEarly.push({ path, reason: "Larger than 200 KB." }); continue; }
      read.push({ path, text: await f.text() });
    }
    const p = planImport(read);
    p.skipped.unshift(...skippedEarly);
    setNotOpened(blocked);
    setPlan(p);
    setPicked(Object.fromEntries(p.agents.map((_, i) => [i, true])));
    if (!p.agents.length) setMsg("No agents or skills found in that folder.");
  }

  async function runImport() {
    if (!plan) return;
    setBusy(true); setMsg("");
    let ok = 0, failed = 0;
    for (let i = 0; i < plan.agents.length; i++) {
      if (!picked[i]) continue;
      const a = plan.agents[i];
      const res = await fetch(`/api/projects/${projectId}/agents`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: a.name, department: a.department, instructions: redactSecrets(a.instructions).text }),
      });
      if (res.ok) ok++; else failed++;
    }
    setBusy(false);
    setMsg(`${ok} agent${ok === 1 ? "" : "s"} imported${failed ? `, ${failed} failed` : ""}.`);
    if (ok) router.refresh();
  }

  const count = Object.values(picked).filter(Boolean).length;
  return (
    <div className="space-y-6">
      <label className="panel hairline rounded-2xl p-6 block cursor-pointer hover:bg-[var(--panel-raised)]">
        <span className="text-sm font-medium">Choose a folder</span>
        <span className="block text-xs text-dim mt-1">Reads only agent and skill files (SKILL.md, AGENTS.md, CLAUDE.md, .claude/agents, .cursor/rules, agents/ folders). Files named like .env, keys or tokens are never opened.</span>
        <input type="file" className="sr-only" multiple
          // @ts-expect-error directory picking is a non-standard attribute
          webkitdirectory="" directory=""
          onChange={(e) => { void onFiles(e.target.files); }} aria-label="Choose a folder" />
      </label>

      {plan && plan.agents.length > 0 && (
        <section aria-label="Import plan">
          <h2 className="text-sm font-semibold mb-2">Plan, nothing created yet</h2>
          <ul className="panel hairline rounded-2xl divide-y divide-[var(--line,rgba(0,0,0,0.08))]">
            {plan.agents.map((a, i) => (
              <li key={a.path} className="p-4 flex gap-3">
                <input type="checkbox" className="mt-1" checked={!!picked[i]} onChange={(e) => setPicked({ ...picked, [i]: e.target.checked })} aria-label={`Import ${a.name}`} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{a.name} <span className="text-xs text-faint font-normal">· {a.source} · {DEPARTMENT_META[a.department as keyof typeof DEPARTMENT_META]?.label ?? "Custom"}</span></p>
                  <p className="text-xs text-dim mt-1 line-clamp-2">{a.instructions}</p>
                  <p className="text-[11px] text-faint mt-1 break-all">{a.path}</p>
                  {a.warnings.map((w) => <p key={w} className="text-[11px] text-amber-700 mt-0.5">{w}</p>)}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex items-center gap-4 mt-4">
            <button type="button" disabled={busy || count === 0} onClick={() => void runImport()} className="rounded-full bg-neutral-900 text-white text-sm px-5 py-2 disabled:opacity-50">Import {count} agent{count === 1 ? "" : "s"}</button>
            <span className="text-xs text-dim">Each imported agent runs on the project's model and follows your plan's credit limits.</span>
          </div>
        </section>
      )}

      {plan && (notOpened > 0 || plan.skipped.length > 0) && (
        <details className="text-xs text-dim">
          <summary className="cursor-pointer">{plan.skipped.length} file{plan.skipped.length === 1 ? "" : "s"} skipped{notOpened ? `, ${notOpened} never opened (secrets)` : ""}</summary>
          <ul className="mt-2 space-y-1">{plan.skipped.slice(0, 40).map((s) => <li key={s.path} className="break-all">{s.path}: {s.reason}</li>)}</ul>
        </details>
      )}
      {msg && <p className="text-sm" role="status">{msg}</p>}
    </div>
  );
}
