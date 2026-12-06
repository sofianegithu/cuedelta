"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check } from "lucide-react";
import Link from "next/link";
import { STARTER_AGENTS, DEPARTMENT_META, DEPARTMENT_GROUPS } from "@/lib/agents/starter-library";
import { PROJECT_TEMPLATES } from "@/lib/templates";

const EVENT_TYPES = [
  "corporate", "conference", "brand_activation", "product_launch", "festival",
  "exhibition", "gala", "wedding", "general",
];

export default function NewProjectWizard() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [eventType, setEventType] = useState("corporate");
  const [brief, setBrief] = useState("");
  const [creditCap, setCreditCap] = useState("");
  const [crew, setCrew] = useState<string[]>(STARTER_AGENTS.map((a) => a.key));
  const [autoAssign, setAutoAssign] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []); // the button stays off until the page is interactive

  function toggleCrew(key: string) {
    setCrew((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name, eventType, brief, creditCap: creditCap || null, ...(autoAssign ? {} : { crew }) }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(j.error ?? "Could not create the project");
      return;
    }
    router.replace(`/app/projects/${j.projectId}`);
    router.refresh();
  }

  return (
    <div className="p-6 md:p-10 max-w-3xl mx-auto w-full">
      <Link href="/app" className="inline-flex items-center gap-1.5 text-sm text-dim hover:text-[var(--text)] mb-6">
        <ArrowLeft size={15} /> Projects
      </Link>
      <h1 className="font-title text-4xl mb-1">New project</h1>
      <p className="text-dim text-sm mb-8">One event, one crew. You can adjust everything later.</p>

      <div className="mb-8">
        <p className="text-xs text-dim mb-2">Start from a template <span className="text-faint">(optional - fills the brief for you)</span></p>
        <div className="flex flex-wrap gap-2">
          {PROJECT_TEMPLATES.map((t) => (
            <button key={t.key} type="button"
              onClick={() => { setEventType(t.eventType); setBrief(t.brief); if (!name) setName(""); }}
              className="text-xs px-3 py-2 rounded-full hairline text-dim hover:text-[var(--text)] hover:bg-[var(--panel-raised)] transition">
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-8">
        <section className="panel p-6 space-y-4">
          <div>
            <label htmlFor="pname" className="block text-xs text-dim mb-1">Project name</label>
            <input id="pname" required value={name} onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Acme Ramadan Gala 2027"
              className="w-full px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-base md:text-sm" />
          </div>
          <div>
            <label htmlFor="etype" className="block text-xs text-dim mb-1">Event type</label>
            <select id="etype" value={eventType} onChange={(e) => setEventType(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm capitalize">
              {EVENT_TYPES.map((t) => (
                <option key={t} value={t} className="capitalize">{t.replaceAll("_", " ")}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="brief" className="block text-xs text-dim mb-1">
              Client brief <span className="text-faint">(paste it - the whole crew reads it)</span>
            </label>
            <textarea id="brief" value={brief} onChange={(e) => setBrief(e.target.value)} rows={7}
              placeholder="Client, goals, audience, dates, venue, budget band, must-haves..."
              className="w-full px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm resize-y" />
          </div>
        </section>

        <section className="panel p-6">
          <h2 className="text-sm font-medium mb-1">Pick the crew</h2>
          <p className="text-xs text-faint mb-4">The Boss agent is always on - it watches the room and flags risks.</p>
          <label className="flex items-start gap-3 p-3.5 rounded-xl hairline mb-3 cursor-pointer">
            <input type="checkbox" checked={autoAssign} onChange={(e) => setAutoAssign(e.target.checked)} className="mt-1" />
            <span>
              <span className="block text-sm font-medium">Auto-assign the best agents</span>
              <span className="block text-xs text-faint">Recommended - an agent reads your brief and staffs the crew, adding specialists when the event needs them.</span>
            </span>
          </label>
          <div className={`space-y-4 ${autoAssign ? "opacity-40 pointer-events-none" : ""}`}>
            {DEPARTMENT_GROUPS.filter((g) => STARTER_AGENTS.some((a) => g.members.includes(a.key))).map((g) => (
              <div key={g.key}>
                <p className="text-[11px] uppercase tracking-[0.12em] text-faint font-semibold mb-2">{g.label}</p>
          <ul className="grid gap-2 sm:grid-cols-2">
                    {STARTER_AGENTS.filter((a) => g.members.includes(a.key)).map((a) => {
                      const on = crew.includes(a.key);
                      const meta = DEPARTMENT_META[a.key];
                      return (
                        <li key={a.key}>
                          <button type="button" onClick={() => toggleCrew(a.key)} aria-pressed={on}
                            className={`w-full text-left p-3.5 rounded-xl hairline transition flex items-start gap-3 ${
                              on ? "bg-[var(--panel-raised)]" : "opacity-55 hover:opacity-80"
                            }`}>
                            <span className="dept-dot mt-1.5" style={{ ["--dept-color" as string]: meta.hue }} />
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium">{a.name}</span>
                              <span className="block text-xs text-faint">{a.tagline}</span>
                            </span>
                            {on && <Check size={15} className="text-[var(--ok)] shrink-0 mt-0.5" />}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="panel p-6">
          <label htmlFor="cap" className="block text-xs text-dim mb-1">
            Project credit cap <span className="text-faint">(optional - agents stop and flag when reached)</span>
          </label>
          <input id="cap" inputMode="decimal" value={creditCap} onChange={(e) => setCreditCap(e.target.value)}
            placeholder="e.g. 200" className="w-40 px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm font-num" />
        </section>

        {error && <p role="alert" className="text-sm text-[var(--danger)]">{error}</p>}
        <button type="submit" disabled={busy || !ready}
          className="px-6 py-3 rounded-xl bg-[var(--accent)] text-white text-sm font-medium disabled:opacity-50">
          {busy ? "Creating..." : "Create project and crew"}
        </button>
      </form>
    </div>
  );
}
