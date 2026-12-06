import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { drainJobs } from "@/lib/jobs/drain";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { STARTER_AGENTS, BOSS_AGENT, DEFAULT_MODEL } from "@/lib/agents/starter-library";
import { planCrew, fallbackCrew, PlannedAgent } from "@/lib/agents/auto-assign";
import { RegistryModel } from "@/lib/llm/adapter";
import { projectLimitFor } from "@/lib/guards";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers create projects" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim().slice(0, 140);
  const eventType = String(body.eventType ?? "general").slice(0, 60);
  const brief = String(body.brief ?? "").slice(0, 20000);
  const creditCap = body.creditCap === null || body.creditCap === undefined || body.creditCap === ""
    ? null
    : Number(body.creditCap);
  const crew: string[] | null = Array.isArray(body.crew) ? body.crew.map(String) : null;
  if (!name) return NextResponse.json({ error: "Project name is required" }, { status: 400 });
  if (creditCap !== null && (!Number.isFinite(creditCap) || creditCap <= 0)) {
    return NextResponse.json({ error: "The credit cap must be a number above 0. Leave it empty for no cap." }, { status: 400 });
  }

  // Plan limit on active projects (matches the pricing page).
  const admin0 = getAdminSupabase();
  const { data: agencyRow } = await admin0.from("agencies").select("plan").eq("id", member.agency_id).single();
  const plan = (agencyRow?.plan as string | undefined) ?? "pilot";
  const limit = projectLimitFor(plan);
  const { count: projectCount } = await admin0
    .from("projects")
    .select("id", { count: "exact", head: true })
    .eq("agency_id", member.agency_id)
    .neq("status", "archived");
  if ((projectCount ?? 0) >= limit) {
    return NextResponse.json({ error: plan === "pilot"
      ? `The free Starter plan includes ${limit} project. Upgrade to Studio for up to 5.`
      : `Your plan includes ${limit} active projects. Upgrade to Agency for unlimited projects.`
    }, { status: 403 });
  }

  // 1. project (RLS: managers may insert)
  const { data: project, error: pErr } = await supabase
    .from("projects")
    .insert({ agency_id: member.agency_id, name, event_type: eventType, credit_cap: creditCap, created_by: member.id })
    .select("id")
    .single();
  if (pErr || !project) return NextResponse.json({ error: pErr?.message ?? "project failed" }, { status: 500 });

  // 2. creator joins the project
  const { error: pmErr } = await supabase.from("project_members").insert({
    project_id: project.id,
    member_id: member.id,
    department: null,
    added_by: member.id,
  });
  if (pmErr) return NextResponse.json({ error: pmErr.message }, { status: 500 });

  // 3. brief into shared memory
  if (brief.trim()) {
    const { error: mErr } = await supabase.from("memory_items").insert({
      agency_id: member.agency_id,
      project_id: project.id,
      type: "brief",
      title: "Client brief",
      content: { text: brief },
      updated_by_member: member.id,
    });
    if (mErr) return NextResponse.json({ error: mErr.message }, { status: 500 });
  }

  // 4. crew: explicit selection, or auto-assign the best agents from the brief
  const admin = getAdminSupabase();
  let picked: PlannedAgent[];
  let autoAssigned = false;
  let usedStarterFallback = false;
  if (crew === null) {
    autoAssigned = true;
    const { data: regModel } = await admin
      .from("model_registry")
      .select("id, provider, model_id, tier, input_usd_per_mtok, output_usd_per_mtok, credit_markup")
      .eq("id", DEFAULT_MODEL)
      .single();
    const planned = regModel
      ? await planCrew({ name, eventType, brief, registryModel: regModel as RegistryModel })
      : null;
    usedStarterFallback = !planned;
    picked = planned ?? fallbackCrew();
  } else {
    picked = STARTER_AGENTS.filter((a) => crew.includes(a.key)).map((a) => ({ ...a }));
  }
  const rows = [...picked, BOSS_AGENT].map((a) => ({
    agency_id: member.agency_id,
    project_id: project.id,
    name: a.name,
    department: a.key.startsWith("custom:") ? "custom" : a.key,
    instructions: a.instructions,
    model_id: DEFAULT_MODEL,
    is_starter: true,
    created_by: member.id,
  }));
  const { error: agErr } = await supabase.from("agents").insert(rows);
  if (agErr) return NextResponse.json({ error: agErr.message }, { status: 500 });

  // 5. welcome event (service role: system events are not user-authored)
  await admin.from("events").insert({
    agency_id: member.agency_id,
    project_id: project.id,
    kind: "system",
    body: `Project created. ${autoAssigned && !usedStarterFallback ? "Crew picked from your brief: " : "Your crew: "}${picked.map((a) => a.name).join(", ") || "no department agents"} + Boss. ${
      brief.trim() ? "Brief saved to shared memory." : "No brief yet - paste one in Memory."
    }`,
  });

  // 6. first run, so the room is never empty: the lead department agent drafts a starter plan and a first decision card.
  if (brief.trim()) {
    try {
      const { data: made } = await admin.from("agents").select("id, department").eq("project_id", project.id).neq("department", "boss").order("created_at", { ascending: true });
      const lead = (made ?? []).find((a) => a.department === "creative") ?? (made ?? [])[0];
      if (lead) {
        const { data: ev } = await admin
          .from("events")
          .insert({
            agency_id: member.agency_id,
            project_id: project.id,
            kind: "system",
            body: "Kickoff: read the brief and give me a short starter plan (3 to 5 bullets), then raise one decision card with your recommendation for the first thing I should approve.",
            mentions: [],
          })
          .select("id")
          .single();
        if (ev) {
          await admin.from("jobs").insert({ kind: "agent_run", payload: { projectId: project.id, agentId: lead.id, triggerEventId: ev.id, depth: 0 } });
          try {
            const { ctx } = await getCloudflareContext({ async: true });
            ctx.waitUntil(drainJobs(3));
          } catch {
            void drainJobs(3);
          }
        }
      }
    } catch {
      // the first run is a nicety; project creation must never fail because of it
    }
  }

  return NextResponse.json({ ok: true, projectId: project.id });
}
