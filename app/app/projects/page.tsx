import Link from "next/link";
import { Plus, AlertTriangle } from "lucide-react";
import { getSessionContext } from "@/lib/supabase/server";
import { AgentAvatar } from "@/components/room/agent-avatar";

import { LocalTime } from "@/components/app/local-time";
export default async function ProjectsDashboard() {
  const { supabase, member } = await getSessionContext();
  if (!member) return null;

  const { data: projects } = await supabase
    .from("projects")
    .select("id, name, event_type, status, created_at")
    .eq("agency_id", member.agency_id)
    .order("created_at", { ascending: false });

  const projectIds = (projects ?? []).map((p) => p.id);
  const [{ data: openCards }, { data: agents }] = projectIds.length
    ? await Promise.all([
        supabase.from("cards").select("project_id, kind").in("project_id", projectIds).eq("status", "open"),
        supabase.from("agents").select("project_id, name, department").in("project_id", projectIds).order("created_at", { ascending: true }),
      ])
    : [{ data: [] as { project_id: string; kind: string }[] }, { data: [] as { project_id: string; name: string; department: string }[] }];
  const decisions = new Map<string, number>();
  const risks = new Map<string, number>();
  for (const c of openCards ?? []) {
    decisions.set(c.project_id, (decisions.get(c.project_id) ?? 0) + 1);
    if (c.kind === "risk") risks.set(c.project_id, (risks.get(c.project_id) ?? 0) + 1);
  }
  const crew = new Map<string, { name: string; department: string }[]>();
  for (const a of agents ?? []) crew.set(a.project_id, [...(crew.get(a.project_id) ?? []), { name: a.name, department: a.department }]);

  return (
    <div className="p-6 md:p-10 max-w-5xl mx-auto w-full">
      <header className="flex items-center justify-between mb-8">
        <div>
          <h1 className="font-title text-4xl">Projects</h1>
          <p className="text-dim text-sm mt-1">Each project gets its own AI production crew.</p>
        </div>
        {member.role === "manager" && (
          <Link href="/app/projects/new"
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--accent)] text-white text-sm font-medium hover:opacity-90 transition">
            <Plus size={16} /> New project
          </Link>
        )}
      </header>

      {!projects || projects.length === 0 ? (
        <div className="panel p-10 text-center">
          <h2 className="font-title text-2xl mb-2">Create your first project</h2>
          <p className="text-dim text-sm max-w-md mx-auto mb-6">
            Name the event, paste the client brief, and pick your crew. Within a minute your Creative Director and
            Budget agents start working in the team room.
          </p>
          {member.role === "manager" ? (
            <Link href="/app/projects/new" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent)] text-white text-sm font-medium">
              <Plus size={16} /> New project
            </Link>
          ) : (
            <p className="text-faint text-xs">A manager creates projects. Ask yours to invite you.</p>
          )}
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => (
            <li key={p.id}>
              <Link href={`/app/projects/${p.id}`}
                className="panel block p-5 hover:border-[var(--border-strong)] transition">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-medium truncate">{p.name}</h2>
                    <p className="text-xs text-faint mt-1 capitalize">{p.event_type.replaceAll("_", " ")}</p>
                  </div>
                  {(risks.get(p.id) ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-xs text-[var(--warn)] shrink-0" title="Open risks">
                      <AlertTriangle size={13} /> {risks.get(p.id)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 mt-4" aria-label="Crew">
                  {(crew.get(p.id) ?? []).slice(0, 6).map((a) => (
                    <AgentAvatar key={a.name} name={a.name} department={a.department} size={30} />
                  ))}
                  {(crew.get(p.id) ?? []).length === 0 && <span className="text-[11px] text-faint">No crew yet</span>}
                </div>
                <div className="flex items-center justify-between mt-4 text-[11px] text-faint">
                  <span>Created <LocalTime iso={p.created_at} /></span>
                  <span className={(decisions.get(p.id) ?? 0) > 0 ? "text-[var(--accent)] font-medium" : ""}>
                    {(decisions.get(p.id) ?? 0) > 0 ? `${decisions.get(p.id)} waiting on you` : "Nothing waiting"}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
