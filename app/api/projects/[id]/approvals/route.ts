import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Log a manager's answer to an agent's approval card (approve, edit or decline). It is stored as a decided
 * decision card, so it shows in Today's done list and the project's cards. The client then posts the answer
 * back to the room so the agent can act on it.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Only a manager can approve this." }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const title = String(body.title ?? "").trim().slice(0, 200);
  const decision = String(body.decision ?? "");
  const note = String(body.note ?? "").trim().slice(0, 1000);
  const effect = body.effect === "spend" ? "spend" : "external";
  if (!title || !["approve", "edit", "decline"].includes(decision)) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  if (decision === "edit" && !note) return NextResponse.json({ error: "Say what to change." }, { status: 400 });
  const { data: project } = await supabase.from("projects").select("id, agency_id").eq("id", projectId).maybeSingle();
  if (!project || project.agency_id !== member.agency_id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const status = decision === "approve" ? "approved" : decision === "edit" ? "revised" : "dismissed";
  const cardTitle = `${effect === "spend" ? "Spend" : "External action"}: ${title}`;
  // The agent's approval already exists as an open card: close that one instead of adding a second.
  const { data: openCards } = await supabase.from("cards").select("id").eq("project_id", projectId).eq("agency_id", member.agency_id).eq("title", cardTitle).eq("status", "open");
  if (openCards?.length) {
    const { error: uErr } = await supabase.from("cards").update({ status, decided_by: member.id, decided_at: new Date().toISOString(), ...(note ? { body: note } : {}) }).in("id", openCards.map((c) => c.id));
    if (uErr) return NextResponse.json({ error: "Could not log that. Try again." }, { status: 500 });
    return NextResponse.json({ ok: true, status });
  }
  const { error } = await supabase.from("cards").insert({
    agency_id: member.agency_id, project_id: projectId, kind: "decision", severity: "low",
    title: cardTitle,
    body: note, status, created_by_member: member.id, decided_by: member.id, decided_at: new Date().toISOString(),
  });
  if (error) return NextResponse.json({ error: "Could not log that. Try again." }, { status: 500 });
  return NextResponse.json({ ok: true, status });
}
