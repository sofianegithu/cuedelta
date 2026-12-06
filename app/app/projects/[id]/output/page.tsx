import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/supabase/server";
import { ExportLink } from "@/components/app/export-link";
import { OutputClient } from "./output-client";

import { LocalTime } from "@/components/app/local-time";
export const dynamic = "force-dynamic";

interface MemItem { id: string; type: string; title: string; content: Record<string, unknown> | null; updated_at: string }
interface Card { id: string; kind: string; title: string; status: string; severity: string | null; decided_at: string | null; created_at: string }

const TYPE_LABEL: Record<string, string> = {
  brief: "Brief", budget_line: "Budget", vendor: "Vendors", timeline: "Run of show", feedback: "Client drafts", note: "Notes",
};

export default async function ProjectOutputPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member) notFound();
  const { data: project } = await supabase
    .from("projects")
    .select("id, name, event_type, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!project) notFound();

  const { data: agencyPlan } = await supabase.from("agencies").select("plan").eq("id", member.agency_id).maybeSingle();
  const exportsLocked = ((agencyPlan?.plan as string | undefined) ?? "pilot") === "pilot";
  const [{ data: memory }, { data: cards }] = await Promise.all([
    supabase
      .from("memory_items")
      .select("id, type, title, content, updated_at")
      .eq("project_id", id)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase
      .from("cards")
      .select("id, kind, title, status, severity, decided_at, created_at")
      .eq("project_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const items = (memory ?? []) as MemItem[];
  const isDeliverable = (m: MemItem) => (m.content as Record<string, unknown> | null)?.deliverable === true;
  const deliverables = items.filter(isDeliverable);
  const candidates = items.filter((m) => !isDeliverable(m) && (m.type === "feedback" || m.type === "note")).slice(0, 8);

  const byType = new Map<string, MemItem[]>();
  for (const m of items) {
    if (isDeliverable(m)) continue;
    const list = byType.get(m.type) ?? [];
    if (list.length < 3) list.push(m);
    byType.set(m.type, list);
  }

  const allCards = (cards ?? []) as Card[];
  const open = allCards.filter((c) => c.status === "open");
  const decided = allCards.filter((c) => c.status !== "open");
  const canManage = member.role === "manager";

  // Actionable "what to do next" list, most blocking first.
  const nextActions: { label: string; href: string; cta: string; state: "blocked" | "ready" }[] = [];
  if (open.length) {
    nextActions.push({
      label: `${open.length} decision${open.length > 1 ? "s" : ""} waiting - the crew is paused on ${open.length > 1 ? "these" : "this"}.`,
      href: `/app/projects/${id}/cards`, cta: "Review decisions", state: "blocked",
    });
  }
  if (canManage && candidates.length && !deliverables.length) {
    nextActions.push({ label: "Mark the drafts that are ready for the client.", href: "#deliverables", cta: "Mark deliverables", state: "ready" });
  }
  nextActions.push({ label: "Share the proposal with the client (read-only link).", href: "#client-link", cta: "Create client link", state: "ready" });
  nextActions.push({ label: "Download the recap PDF and budget workbook.", href: "#downloads", cta: "Downloads", state: "ready" });

  return (
    <div className="p-5 md:p-10 max-w-3xl mx-auto w-full space-y-6">
      <div>
        <p className="text-[11px] uppercase tracking-wide text-faint mb-1">
          <Link href={`/app/projects/${id}`} className="hover:underline">{project.name}</Link> / Output
        </p>
        <h1 className="font-title text-3xl md:text-4xl">Project output</h1>
        <p className="text-dim text-sm mt-1">Everything the crew produced, ready to hand over.</p>
      </div>

      <section className="panel p-5" id="next">
        <h2 className="text-sm font-medium mb-3">What to do next</h2>
        <ol className="space-y-2.5">
          {nextActions.map((a, i) => (
            <li key={i} className="flex items-center justify-between gap-3">
              <span className="text-sm flex items-start gap-2.5 min-w-0">
                <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${a.state === "blocked" ? "bg-[var(--warn)]" : "bg-[var(--accent)]"}`} aria-hidden />
                <span className="leading-snug">{a.label}</span>
              </span>
              <a href={a.href} className="shrink-0 text-xs px-3 py-1.5 rounded-lg hairline hover:bg-[var(--panel-raised)]">{a.cta}</a>
            </li>
          ))}
        </ol>
        <p className="text-[11px] text-faint mt-3">
          {open.length ? "Blocked on your decisions." : "Nothing blocking - ready to send."}
        </p>
      </section>

      <div id="client-link"><OutputClient projectId={id} canManage={canManage} deliverables={deliverables.map((m) => ({ id: m.id, type: m.type, title: m.title }))}
        candidates={candidates.map((m) => ({ id: m.id, type: m.type, title: m.title }))} /></div>

      <section className="panel p-5 space-y-3" id="downloads">
        <h2 className="text-sm font-medium">Downloads</h2>
        <div className="flex flex-wrap gap-2">
          <Link href={`/app/projects/${id}/pack`} className="px-4 py-2.5 rounded-xl hairline text-sm hover:bg-[var(--panel-raised)]">Proposal pack</Link>
          <Link href={`/app/projects/${id}/bible`} className="px-4 py-2.5 rounded-xl hairline text-sm hover:bg-[var(--panel-raised)]">Show bible</Link>
          <ExportLink href={`/api/projects/${id}/export?type=recap`} locked={exportsLocked} className="px-4 py-2.5 rounded-xl bg-[var(--accent)] text-white text-sm font-medium" lockedClassName="px-4 py-2.5 rounded-xl hairline text-sm text-faint opacity-70 inline-flex items-center gap-1.5">Recap PDF</ExportLink>
          <ExportLink href={`/api/projects/${id}/export?type=budget`} locked={exportsLocked} className="px-4 py-2.5 rounded-xl hairline text-sm hover:bg-[var(--panel-raised)]" lockedClassName="px-4 py-2.5 rounded-xl hairline text-sm text-faint opacity-70 inline-flex items-center gap-1.5">Budget XLSX</ExportLink>
          <ExportLink href={`/api/projects/${id}/export?type=runofshow`} locked={exportsLocked} className="px-4 py-2.5 rounded-xl hairline text-sm hover:bg-[var(--panel-raised)]" lockedClassName="px-4 py-2.5 rounded-xl hairline text-sm text-faint opacity-70 inline-flex items-center gap-1.5">Run of show XLSX</ExportLink>
        </div>
        <p className="text-[11px] text-faint">Exports are part of Studio and Agency. On the free plan the buttons are locked.</p>
      </section>

      {[...byType.entries()].filter(([t]) => t !== "brief").map(([type, list]) => (
        <section key={type} className="panel p-5">
          <h2 className="text-sm font-medium mb-3">{TYPE_LABEL[type] ?? type}</h2>
          <ul className="space-y-2.5">
            {list.map((m) => (
              <li key={m.id} className="text-sm">
                <p className="leading-snug">{m.title}</p>
                <p className="text-[11px] text-faint"><LocalTime iso={m.updated_at} /></p>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <section className="panel p-5">
        <h2 className="text-sm font-medium mb-3">Decision log</h2>
        {allCards.length === 0 && <p className="text-sm text-dim">No decisions yet. Cards the Boss raises land here.</p>}
        <ul className="space-y-2">
          {open.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-3 text-sm panel-raised hairline rounded-lg px-3 py-2.5">
              <span className="leading-snug">{c.title}</span>
              <span className="shrink-0 text-[10px] uppercase tracking-wide text-[var(--accent)] font-medium mt-0.5">Open</span>
            </li>
          ))}
          {decided.map((c) => (
            <li key={c.id} className="flex items-start justify-between gap-3 text-sm px-3 py-2">
              <span className="leading-snug text-dim">{c.title}</span>
              <span className={`shrink-0 text-[10px] uppercase tracking-wide mt-0.5 ${c.status === "approved" ? "text-[var(--accent)]" : "text-faint"}`}>{c.status}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
