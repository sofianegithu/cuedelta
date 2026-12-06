import { notFound } from "next/navigation";
import Link from "next/link";
import { CapEditor } from "@/components/app/cap-editor";
import { getSessionContext } from "@/lib/supabase/server";
import { TeamRoom, type RoomEvent } from "@/components/room/team-room";
import { CrewStrip } from "@/components/room/crew-strip";
import { ExportLink } from "@/components/app/export-link";
import { LayoutDashboard, Brain } from "lucide-react";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member) return null;

  const { data: project } = await supabase
    .from("projects")
    .select("id, name, event_type, credit_cap")
    .eq("id", id)
    .maybeSingle();
  if (!project) notFound();

  const [{ data: agents }, { data: events }, { data: members }, { data: memory }, { data: cards }] =
    await Promise.all([
      supabase.from("agents").select("id, name, department").eq("project_id", id).order("created_at", { ascending: true }),
      supabase.from("events").select("id, kind, author_member, author_agent, department, body, citations, model_id, credits, blocks, created_at")
        .eq("project_id", id).order("id", { ascending: true }).limit(200),
      supabase.from("project_members").select("member_id, members(display_name)").eq("project_id", id),
      supabase.from("memory_items").select("id, type, title, updated_at").eq("project_id", id).order("updated_at", { ascending: false }).limit(20),
      supabase.from("cards").select("id, kind, title, severity, status").eq("project_id", id).eq("status", "open").limit(20),
    ]);

  const { data: agencyPlan } = await supabase.from("agencies").select("plan").eq("id", member.agency_id).maybeSingle();
  const exportsLocked = ((agencyPlan?.plan as string | undefined) ?? "pilot") === "pilot";

  const memberNames: Record<string, string> = {};
  for (const m of members ?? []) {
    const rel = m.members as unknown as { display_name: string } | null;
    memberNames[m.member_id] = rel?.display_name || "Team member";
  }

  const isInProject = (members ?? []).some((m) => m.member_id === member.id);

  return (
    <div className="flex flex-col h-[calc(100dvh-7.5rem)] md:h-[calc(100dvh-7.5rem)] md:h-dvh min-h-0">
      <header className="border-b border-[var(--border)] px-4 md:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
        <div className="min-w-0">
          <h1 className="font-title text-xl md:text-2xl truncate">{project.name}</h1>
          <p className="text-xs text-faint capitalize">{project.event_type.replaceAll("_", " ")}</p>
        </div>
        <nav className="flex items-center gap-2 text-xs overflow-x-auto whitespace-nowrap -mx-1 px-1 pb-0.5">
          <Link href={`/app/projects/${id}/board`} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
            Board
          </Link>
          <Link href={`/app/projects/${id}/cards`} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
            Cards {(cards ?? []).length > 0 && <span className="font-num text-[var(--warn)]">{(cards ?? []).length}</span>}
          </Link>
          <Link href={`/app/projects/${id}/vendors`} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
            Vendors
          </Link>
          <Link href={`/app/projects/${id}/memory`} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
            Memory
          </Link>
          <Link href={`/app/projects/${id}/output`} className="px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] font-medium transition">
            Output
          </Link>
          <ExportLink href={`/api/projects/${id}/export?type=recap`} locked={exportsLocked} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
            <span className="sm:hidden">PDF</span><span className="hidden sm:inline">Recap PDF</span>
          </ExportLink>
          <ExportLink href={`/api/projects/${id}/export?type=budget`} locked={exportsLocked} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
            <span className="sm:hidden">XLSX</span><span className="hidden sm:inline">Budget XLSX</span>
          </ExportLink>
          {member.role === "manager" && (
            <Link href={`/app/projects/${id}/agents/new`} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
              + Agent
            </Link>
          )}
          {member.role === "manager" && <CapEditor projectId={id} cap={project.credit_cap != null ? Number(project.credit_cap) : null} />}
          {member.role === "manager" && (
            <a href={`/api/projects/${id}/agents/export`} className="px-3 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] transition">
              <span className="sm:hidden">Bundle</span><span className="hidden sm:inline">Export team</span>
            </a>
          )}
        </nav>
      </header>

      {/* crew strip with live thinking/queued status rings */}
      <CrewStrip
        projectId={id}
        agents={(agents ?? []).map((a) => ({ id: a.id, name: a.name, department: a.department }))}
      />

      <div className="flex-1 flex min-h-0">
        <main className="flex-1 min-w-0">
          <TeamRoom
            projectId={id}
            initialEvents={(events ?? []) as RoomEvent[]}
            agents={(agents ?? []).map((a) => ({ id: a.id, name: a.name, department: a.department }))}
            memberNames={memberNames}
            canPost={isInProject || member.role === "manager"}
            canDecide={member.role === "manager"}
          />
        </main>

        <aside className="hidden lg:block w-80 shrink-0 border-l border-[var(--border)] p-5 overflow-y-auto space-y-7 bg-[var(--panel)]/40">
          <section>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint mb-3 flex items-center gap-1.5">
              <LayoutDashboard size={13} /> Open cards
            </h2>
            {(cards ?? []).length === 0 ? (
              <p className="text-xs text-faint">No open decisions or risks.</p>
            ) : (
              <ul className="space-y-2.5">
                {(cards ?? []).slice(0, 6).map((c) => (
                  <li key={c.id} className="panel hairline rounded-xl p-3.5">
                    <p className="text-xs font-medium leading-snug">{c.title}</p>
                    <p className="text-[10px] text-faint mt-1 capitalize">{c.kind}{c.severity ? ` · ${c.severity}` : ""}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-faint mb-3 flex items-center gap-1.5">
              <Brain size={13} /> Memory
            </h2>
            {(memory ?? []).length === 0 ? (
              <p className="text-xs text-faint">Nothing saved yet. Agents write briefs, budget lines, vendors and feedback here.</p>
            ) : (
              <ul className="space-y-1.5">
                {(memory ?? []).map((m) => (
                  <li key={m.id} className="text-xs">
                    <span className="text-faint capitalize">[{m.type.replace("_", " ")}]</span> {m.title}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
