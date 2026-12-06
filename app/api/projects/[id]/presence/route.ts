import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/** Which agents are currently working or queued for this project. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = getAdminSupabase();
  const since = new Date(Date.now() - 180_000).toISOString();
  const [{ data: runs }, { data: jobs }] = await Promise.all([
    admin
      .from("runs")
      .select("agent_id, error")
      .eq("project_id", projectId)
      .eq("status", "running")
      .gte("started_at", since),
    admin
      .from("jobs")
      .select("payload")
      .eq("kind", "agent_run")
      .eq("status", "queued")
      .eq("payload->>projectId", projectId)
      .gte("created_at", new Date(Date.now() - 600_000).toISOString()),
  ]);

  const live = (runs ?? []).filter((r) => r.error !== "stopped");
  const running = [...new Set(live.map((r) => r.agent_id as string))];
  // Live phase while a run is open ("phase:searching" or "phase:writing"); the runner clears it when done.
  const phases: Record<string, string> = {};
  for (const r of live) if (typeof r.error === "string" && r.error.startsWith("phase:")) phases[r.agent_id as string] = r.error.slice(6);
  const queued = [
    ...new Set(
      (jobs ?? [])
        .map((j) => (j.payload as { agentId?: string } | null)?.agentId)
        .filter((x): x is string => !!x)
    ),
  ];
  return NextResponse.json({ running, queued, phases });
}
