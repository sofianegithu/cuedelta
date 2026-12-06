import { NextResponse } from "next/server";
import { hasDrainSecret } from "@/lib/safe-compare";
import { randomBytes } from "crypto";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { STARTER_AGENTS, BOSS_AGENT, DEFAULT_MODEL } from "@/lib/agents/starter-library";

export const runtime = "nodejs";
export const maxDuration = 60;

const DEMO_EMAIL = "demo@crew.demo";
const DEMO_AGENCY = "Aurora Events (Demo)";
const DEMO_PROJECT = "Lumen Gala 2026";

/**
 * One-shot demo seeder (M8). Protected by the shared drain secret, not linked anywhere.
 * Creates a curated demo agency with a realistic project so the product can be shown
 * to clients without touching real data. Idempotent: wipes and rebuilds the demo agency.
 * Returns the demo login password once, over this protected channel only.
 */
export async function POST(req: Request) {
  // Off unless ALLOW_DEMO_SEED=1 is set on the worker: never reachable in normal production.
  if (process.env.ALLOW_DEMO_SEED !== "1") return NextResponse.json({ error: "Not found" }, { status: 404 });
  if (!hasDrainSecret(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const admin = getAdminSupabase();

  // 1. demo auth user, fresh password each run
  const password = randomBytes(12).toString("base64url") + "Q9!";
  let userId: string | null = null;
  const { data: created } = await admin.auth.admin.createUser({
    email: DEMO_EMAIL,
    password,
    email_confirm: true,
  });
  if (created?.user) {
    userId = created.user.id;
  } else {
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 });
    userId = list?.users.find((u) => u.email === DEMO_EMAIL)?.id ?? null;
    if (!userId) return NextResponse.json({ error: "could not create demo user" }, { status: 500 });
    await admin.auth.admin.updateUserById(userId, { password });
  }

  // 2. wipe any previous demo agency for this user (cascades all content)
  const { data: oldMembers } = await admin.from("members").select("agency_id").eq("user_id", userId);
  for (const m of oldMembers ?? []) {
    await admin.from("agencies").delete().eq("id", m.agency_id);
  }

  // 3. agency + member + project
  const { data: agency, error: aErr } = await admin
    .from("agencies")
    .insert({ name: DEMO_AGENCY })
    .select("id")
    .single();
  if (aErr || !agency) return NextResponse.json({ error: aErr?.message ?? "agency failed" }, { status: 500 });
  const A = agency.id;

  const { data: memberRow, error: mErr } = await admin
    .from("members")
    .insert({ agency_id: A, user_id: userId, role: "manager", display_name: "Demo Producer", email: DEMO_EMAIL })
    .select("id")
    .single();
  if (mErr || !memberRow) return NextResponse.json({ error: mErr?.message ?? "member failed" }, { status: 500 });
  const M = memberRow.id;

  await admin.rpc("grant_credits", { p_agency: A, p_amount: 500, p_kind: "grant", p_note: "Pilot plan starting credits" });

  const { data: project, error: pErr } = await admin
    .from("projects")
    .insert({ agency_id: A, name: DEMO_PROJECT, event_type: "gala", credit_cap: 200, created_by: M })
    .select("id")
    .single();
  if (pErr || !project) return NextResponse.json({ error: pErr?.message ?? "project failed" }, { status: 500 });
  const P = project.id;
  await admin.from("project_members").insert({ project_id: P, member_id: M, added_by: M });

  // 4. the crew (bulk insert to stay under the worker subrequest limit)
  const agentIds: Record<string, string> = {};
  const { data: agentRows, error: agErr } = await admin
    .from("agents")
    .insert([...STARTER_AGENTS, BOSS_AGENT].map((s) => ({
      agency_id: A, project_id: P, name: s.name, department: s.key,
      instructions: s.instructions, model_id: DEFAULT_MODEL, is_starter: true, created_by: M,
    })))
    .select("id, department");
  if (agErr || !agentRows) return NextResponse.json({ error: agErr?.message ?? "agents failed" }, { status: 500 });
  for (const a of agentRows) agentIds[a.department] = a.id;

  // 5. shared memory (bulk insert; ids mapped back by title)
  const memoryRows = [
    { type: "brief", title: "Lumen Gala 2026 - Client brief", by: undefined as string | undefined, content: {
      text: "Client: Lumen Foundation (charity). Black-tie fundraising gala, 300 guests, Dubai Opera, Thursday Dec 18 2026. Goal: raise 400k AED for youth arts programs. Tone: elegant, modern, not stuffy. Must include a silent auction and a 20-min headline performance. Total budget ceiling 250k AED.",
    } },
    { type: "budget_line", title: "Venue - Dubai Opera", by: "budget", content: { category: "venue", item: "Dubai Opera rental + staffing", qty: 1, unit_cost: 85000, total: 85000, currency: "AED", status: "estimate" } },
    { type: "budget_line", title: "Catering - 300 guests", by: "budget", content: { category: "catering", item: "3-course dinner + drinks package", qty: 300, unit_cost: 320, total: 96000, currency: "AED", status: "estimate" } },
    { type: "budget_line", title: "AV & lighting", by: "budget", content: { category: "production", item: "Sound, stage lighting, 2 LED walls, show caller", qty: 1, unit_cost: 42000, total: 42000, currency: "AED", status: "quoted" } },
    { type: "timeline", title: "Lumen Gala 2026 Run-of-Show", by: "runofshow", content: {
      text: "14:00 load-in, 16:30 AV check, 17:30 rehearsal with headline act, 18:30 doors, 19:15 welcome + dinner, 20:30 silent auction opens, 21:00 headline performance (20 min), 21:30 auction closes + pledges, 22:00 closing remarks, 22:30 strike.",
    } },
    { type: "vendor", title: "StageRight AV", by: "budget", content: { category: "production", status: "quoted", notes: "Quoted 42k AED all-in. Worked Dubai Opera twice this year. Hold expires Dec 10." } },
    { type: "vendor", title: "Zafaran Catering", by: "budget", content: { category: "catering", status: "shortlisted", notes: "Tasting scheduled Dec 5, 14:00 at their Dubai Studio City kitchen. 320 AED/head estimate." } },
    { type: "feedback", title: "Client feedback - Nov 28 call", by: "clientcomms", content: { sentiment: "request", text: "Client wants the auction to feel premium, not like a raffle. Asked for a champagne reception on arrival (not in current budget). Wants weekly Friday updates." } },
  ];
  const { data: memInserted, error: memErr } = await admin
    .from("memory_items")
    .insert(memoryRows.map((m) => ({
      agency_id: A, project_id: P, type: m.type, title: m.title, content: m.content,
      updated_by_agent: m.by ? agentIds[m.by] : null,
    })))
    .select("id, title");
  if (memErr || !memInserted) return NextResponse.json({ error: memErr?.message ?? "memory failed" }, { status: 500 });
  const memId = new Map(memInserted.map((m) => [m.title, m.id as string]));
  const briefId = memId.get("Lumen Gala 2026 - Client brief")!;
  const venueId = memId.get("Venue - Dubai Opera")!;
  const cateringId = memId.get("Catering - 300 guests")!;
  const avId = memId.get("AV & lighting")!;
  const rosId = memId.get("Lumen Gala 2026 Run-of-Show")!;
  const vendorAvId = memId.get("StageRight AV")!;
  const feedbackId = memId.get("Client feedback - Nov 28 call")!;

  // 6. team room history (spread over yesterday evening)
  const T0 = Date.now() - 18 * 3600_000;
  const at = (min: number) => new Date(T0 + min * 60_000).toISOString();

  type Ev = {
    kind: string; body: string; agent?: string; member?: boolean; dept?: string;
    citations?: string[]; mentions?: string[]; credits?: number; min: number; cardId?: string;
  };
  const events: Ev[] = [
    { kind: "message", member: true, dept: "creative", min: 0, body: "@creative two concept directions for the Lumen Gala please. Black-tie charity, 300 guests, Dubai Opera, Dec 18. Client wants elegant but modern." },
    { kind: "agent_output", agent: "creative", dept: "creative", min: 1, credits: 3.12, citations: [briefId], body: "Two directions for Lumen.\n\n1) \"Aurora Table\" - the whole room glows. Tables underlit in shifting amber and teal, a single sculptural light installation above the dance floor, auction lots projected as slow-moving art between courses. Effort: medium. It photographs beautifully, which matters for donor social posts.\n\n2) \"Gallery Night\" - the gala as an art opening. Youth program artworks on easels down the entry, each table named after a young artist, the headline act framed like a private view. Effort: low, and it ties the cause directly to the room.\n\nBoth work within the brief. Aurora Table is the stronger donor moment; Gallery Night is cheaper and warmer. Cost notes go to @budget." },
    { kind: "handoff", agent: "creative", dept: "creative", min: 1, body: "handed work to budget" },
    { kind: "agent_output", agent: "budget", dept: "budget", min: 3, credits: 3.41, citations: [briefId, venueId], body: "First pass on the 250k ceiling.\n\nCommitted estimates: venue 85k (Dubai Opera, estimate), AV 42k (StageRight, quoted). That leaves 123k for catering, decor, entertainment and contingency.\n\nCatering at 320 AED/head lands at 96k, leaving 27k. Aurora Table's lighting install adds roughly 18-25k, Gallery Night's easels and print roughly 4-6k. So: Aurora Table leaves almost no contingency, Gallery Night leaves about 20k.\n\nNumbers saved to memory. Flag: the champagne reception the client asked for on the Nov 28 call is not in any of this yet, roughly 9k more." },
    { kind: "memory_change", agent: "budget", dept: "budget", min: 3, citations: [cateringId], body: "budget_line \"Catering - 300 guests\" added" },
    { kind: "memory_change", agent: "budget", dept: "budget", min: 3, citations: [avId], body: "budget_line \"AV & lighting\" added" },
    { kind: "message", member: true, dept: "runofshow", min: 6, body: "@runofshow draft the event flow, doors 18:30, headline act gets 20 minutes around 21:00" },
    { kind: "agent_output", agent: "runofshow", dept: "runofshow", min: 7, credits: 2.87, citations: [briefId], body: "Draft flow saved to memory.\n\n14:00 load-in, 16:30 AV check, 17:30 rehearsal with the headline act, 18:30 doors, 19:15 welcome + dinner, 20:30 silent auction opens, 21:00 headline performance, 21:30 auction closes, 22:00 closing, 22:30 strike.\n\nTwo dependencies to watch: the light installation for Aurora Table must rig before the 16:30 AV check, and the auction screens need 45 minutes of content testing inside that window." },
    { kind: "memory_change", agent: "runofshow", dept: "runofshow", min: 7, citations: [rosId], body: "timeline \"Lumen Gala 2026 Run-of-Show\" added" },
    { kind: "message", member: true, dept: "clientcomms", min: 9, body: "@clientcomms draft the Friday client update, cover the two concepts and the catering tasting" },
    { kind: "agent_output", agent: "clientcomms", dept: "clientcomms", min: 10, credits: 2.64, citations: [feedbackId, cateringId], body: "DRAFT, for team review before it goes out:\n\nSubject: Lumen Gala 2026 - concept directions + tasting invite\n\nHi Noura,\n\nTwo creative directions are ready for your call: \"Aurora Table\", an immersive lighting-led room built for donor moments, and \"Gallery Night\", a warmer concept putting the youth program's own artwork at the centre. Both respect the 250k ceiling; we have flagged that the arrival champagne reception would add roughly 9k AED.\n\nCatering tasting with Zafaran is Thursday Dec 5 at 14:00, Dubai Studio City. Can you make it?\n\nBest,\nAurora Events" },
    { kind: "memory_change", agent: "clientcomms", dept: "clientcomms", min: 10, citations: [feedbackId], body: "feedback \"Client feedback - Nov 28 call\" updated" },
    { kind: "agent_output", agent: "budget", dept: "budget", min: 13, credits: 2.55, citations: [vendorAvId], body: "One time-sensitive note: StageRight's 42k quote hold expires Dec 10. If we want the LED walls at that price, the venue decision needs to land this week." },
    { kind: "handoff", agent: "budget", dept: "budget", min: 13, body: "handed work to clientcomms" },
    { kind: "agent_output", agent: "clientcomms", dept: "clientcomms", min: 15, credits: 1.98, citations: [vendorAvId], body: "Good catch. I will fold the Dec 10 quote expiry into the Friday update as an ask: venue sign-off by Dec 8 keeps the quoted AV price and both concept options open." },
  ];

  const { error: evErr } = await admin.from("events").insert(
    events.map((e) => ({
      agency_id: A,
      project_id: P,
      kind: e.kind,
      author_member: e.member ? M : null,
      author_agent: e.agent ? agentIds[e.agent] : null,
      department: e.dept ?? null,
      body: e.body,
      citations: e.citations ?? [],
      mentions: e.mentions ?? [],
      model_id: e.kind === "agent_output" ? DEFAULT_MODEL : null,
      credits: e.credits ?? null,
      created_at: at(e.min),
    }))
  );
  if (evErr) return NextResponse.json({ error: "events: " + evErr.message }, { status: 500 });

  // 7. boss cards
  const cards = [
    {
      kind: "decision", department: "boss", severity: null, status: "open",
      title: "Venue hold: confirm Dubai Opera by Dec 8",
      body: "StageRight's quoted AV price expires Dec 10 and both concept directions depend on the Dubai Opera stage plan. Confirming the venue by Dec 8 keeps every option open.",
      options: [
        { id: "opt_a", title: "Confirm Dubai Opera now", pros: "Locks the 42k AV quote and both concepts", cons: "Commits 85k before the client call", cost: "85k AED", time: "this week" },
        { id: "opt_b", title: "Ask for a 1-week extension on the AV hold", pros: "Buys decision time at no cost", cons: "StageRight may decline in season", cost: "0", time: "2 days" },
        { id: "opt_c", title: "Price Madinat Theatre as a fallback", pros: "Real negotiating leverage", cons: "A week of extra producer time", cost: "staff time", time: "1 week" },
      ],
      recommendation: "opt_a",
    },
    {
      kind: "risk", department: "budget", severity: "medium", status: "open",
      title: "Champagne reception is unfunded",
      body: "The client asked for an arrival champagne reception on the Nov 28 call. Roughly 9k AED, and it is in no budget line yet. Either add it explicitly or set expectations in Friday's update.",
      options: [],
      recommendation: null,
    },
    {
      kind: "idea", department: "boss", severity: null, status: "open",
      title: "Auction paddle tech sponsor",
      body: "A payments or fintech sponsor covering the paddle-bid platform (about 6k) gets logo placement at the exact moment donors spend money. Worth one outreach email.",
      options: [],
      recommendation: null,
    },
    {
      kind: "idea", department: "creative", severity: null, status: "accepted",
      title: "Projection-mapped entrance tunnel",
      body: "Turn the Opera entrance corridor into a 20-second projected story of the youth program. Donors walk through the cause before they sit down.",
      options: [],
      recommendation: null,
    },
  ];
  const { data: cardRows, error: cardErr } = await admin
    .from("cards")
    .insert(
      cards.map((c) => ({
        agency_id: A, project_id: P, kind: c.kind, department: c.department, severity: c.severity,
        title: c.title, body: c.body, options: c.options, recommendation: c.recommendation,
        status: c.status, created_by_agent: agentIds.boss,
        ...(c.status !== "open" ? { decided_by: M, decided_at: at(1035) } : {}),
        created_at: at(20),
      }))
    )
    .select("id, title");
  if (cardErr || !cardRows) return NextResponse.json({ error: "cards: " + (cardErr?.message ?? "failed") }, { status: 500 });
  const cardId = new Map(cardRows.map((c) => [c.title, c.id as string]));
  const { error: ceErr } = await admin.from("events").insert(
    cards.map((c) => ({
      agency_id: A, project_id: P, kind: "card", author_agent: agentIds.boss, department: "boss",
      body: `${c.kind === "decision" ? "Decision" : c.kind === "risk" ? "Risk flag" : "Idea"}: ${c.title}`,
      card_id: cardId.get(c.title)!, created_at: at(20),
    }))
  );
  if (ceErr) return NextResponse.json({ error: "card events: " + ceErr.message }, { status: 500 });

  // 8. runs + credit settlement, mirroring production reserve/settle
  const runSpec = [
    { agent: "creative", credits: 3.12, in: 4200, out: 900, doneAt: 1005 },
    { agent: "budget", credits: 3.41, in: 4600, out: 1100, doneAt: 1022 },
    { agent: "runofshow", credits: 2.87, in: 3900, out: 850, doneAt: 960 },
    { agent: "clientcomms", credits: 2.64, in: 3600, out: 950, doneAt: 1041 },
    { agent: "budget", credits: 2.55, in: 3400, out: 700, doneAt: 1058 },
    { agent: "clientcomms", credits: 1.98, in: 2700, out: 600, doneAt: 1066 },
    { agent: "boss", credits: 4.05, in: 8100, out: 1300, doneAt: 1074 },
  ];
  const { data: runRows, error: runErr } = await admin
    .from("runs")
    .insert(
      runSpec.map((r) => ({
        agency_id: A, project_id: P, agent_id: agentIds[r.agent], model_id: DEFAULT_MODEL,
        status: "done", tokens_in: r.in, tokens_out: r.out, cost_usd: 0, credits_charged: r.credits,
        started_at: at(r.doneAt - 6), finished_at: at(r.doneAt),
      }))
    )
    .select("id, credits_charged");
  if (runErr || !runRows) return NextResponse.json({ error: "runs: " + (runErr?.message ?? "failed") }, { status: 500 });

  // one live + one queued run so the Board and Today pages show the crew mid-work
  await admin.from("runs").insert([
    { agency_id: A, project_id: P, agent_id: agentIds.creative, model_id: DEFAULT_MODEL,
      status: "running", tokens_in: 0, tokens_out: 0, cost_usd: 0, credits_charged: 0, started_at: at(0) },
    { agency_id: A, project_id: P, agent_id: agentIds.budget, model_id: DEFAULT_MODEL,
      status: "queued", tokens_in: 0, tokens_out: 0, cost_usd: 0, credits_charged: 0 },
  ]);
  let spent = 0;
  for (const run of runRows) {
    const credits = Number(run.credits_charged);
    await admin.rpc("reserve_credits", { p_agency: A, p_project: P, p_amount: 9, p_run: run.id });
    await admin.rpc("settle_credits", { p_agency: A, p_project: P, p_reserved: 9, p_actual: credits, p_run: run.id });
    spent += credits;
  }

  return NextResponse.json({
    ok: true,
    email: DEMO_EMAIL,
    password,
    agency: DEMO_AGENCY,
    project: DEMO_PROJECT,
    spent: Math.round(spent * 100) / 100,
  });
}
