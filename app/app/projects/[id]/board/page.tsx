import { notFound } from "next/navigation";
import Link from "next/link";
import { getSessionContext } from "@/lib/supabase/server";

interface RunRow {
  id: string;
  status: string;
  created_at: string;
  finished_at: string | null;
  agents: { name: string } | null;
}
interface CardRow {
  id: string;
  kind: string;
  title: string;
  severity: string | null;
  status: string;
  decided_at: string | null;
  created_at: string;
}

function Col({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <section className="panel p-3 min-w-0">
      <h3 className="text-[11px] uppercase tracking-widest text-faint px-2 pt-1 pb-3 flex justify-between">
        <span>{title}</span><span className="font-num">{count}</span>
      </h3>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

import { LocalTime } from "@/components/app/local-time";
export default async function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member) return null;

  const { data: project } = await supabase.from("projects").select("id, name").eq("id", id).maybeSingle();
  if (!project) notFound();

  const [{ data: runs }, { data: cards }] = await Promise.all([
    supabase.from("runs").select("id, status, created_at, finished_at, agents(name)")
      .eq("project_id", id).order("created_at", { ascending: false }).limit(30),
    supabase.from("cards").select("id, kind, title, severity, status, decided_at, created_at")
      .eq("project_id", id).order("created_at", { ascending: false }).limit(30),
  ]);

  const allRuns = (runs ?? []) as unknown as RunRow[];
  const allCards = (cards ?? []) as unknown as CardRow[];
  const queued = allRuns.filter((r) => r.status === "queued");
  const working = allRuns.filter((r) => r.status === "running");
  const needsYou = allCards.filter((c) => c.status === "open");
  const done = [
    ...allRuns.filter((r) => r.status === "done").slice(0, 6).map((r) => ({
      id: `r-${r.id}`,
      title: `${r.agents?.name ?? "Agent"} finished a run`,
      sub: r.finished_at ? new Date(r.finished_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "",
    })),
    ...allCards.filter((c) => c.status !== "open").slice(0, 6).map((c) => ({
      id: `c-${c.id}`, title: c.title, sub: c.status,
    })),
  ].slice(0, 10);

  const time = (t: string) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto w-full">
      <header className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 className="font-title text-4xl">{project.name}</h1>
          <p className="text-dim text-sm mt-1">The crew's work, as it moves. Open a card to see the thread behind it.</p>
        </div>
        <Link href={`/app/projects/${id}`} className="text-xs text-faint hover:text-[var(--text)] shrink-0">Open room →</Link>
      </header>
      <div className="grid gap-3 md:grid-cols-4">
        <Col title="Queued" count={queued.length}>
          {queued.length === 0 && <p className="text-xs text-faint px-2 pb-2">Nothing waiting.</p>}
          {queued.map((r) => (
            <div key={r.id} className="panel-raised rounded-lg p-3">
              <p className="text-xs text-faint mb-1">{r.agents?.name ?? "Agent"}</p>
              <p className="text-sm">Agent run</p>
              <p className="font-num text-[10px] text-faint mt-1.5" suppressHydrationWarning><LocalTime iso={r.created_at} mode="time" /></p>
            </div>
          ))}
        </Col>
        <Col title="Working" count={working.length}>
          {working.length === 0 && <p className="text-xs text-faint px-2 pb-2">No agents running.</p>}
          {working.map((r) => (
            <div key={r.id} className="panel-raised rounded-lg p-3 border-l-2 border-l-[var(--ok)]">
              <p className="text-xs text-faint mb-1">{r.agents?.name ?? "Agent"}</p>
              <p className="text-sm">Working…</p>
              <div className="h-1 rounded-full bg-[var(--panel)] mt-2.5 overflow-hidden">
                <div className="h-full w-2/3 bg-[var(--ok)] rounded-full animate-pulse" />
              </div>
            </div>
          ))}
        </Col>
        <Col title="Needs you" count={needsYou.length}>
          {needsYou.length === 0 && <p className="text-xs text-faint px-2 pb-2">All clear.</p>}
          {needsYou.map((c) => (
            <Link key={c.id} href={`/app/projects/${id}/cards`}
              className={`block panel-raised rounded-lg p-3 hover:border-[var(--border-strong)] transition ${c.kind === "decision" ? "border-l-2 border-l-[var(--accent)]" : c.severity === "high" ? "border-l-2 border-l-[var(--danger)]" : ""}`}>
              <p className="text-[10px] uppercase tracking-wide text-faint mb-1">{c.kind}{c.severity ? ` · ${c.severity}` : ""}</p>
              <p className="text-sm">{c.title}</p>
            </Link>
          ))}
        </Col>
        <Col title="Done" count={done.length}>
          {done.length === 0 && <p className="text-xs text-faint px-2 pb-2">Nothing finished yet.</p>}
          {done.map((d) => (
            <div key={d.id} className="panel-raised rounded-lg p-3 opacity-70">
              <p className="text-sm">{d.title}</p>
              {d.sub && <p className="text-[10px] text-faint mt-1 capitalize" suppressHydrationWarning>{d.sub}</p>}
            </div>
          ))}
        </Col>
      </div>
    </div>
  );
}
