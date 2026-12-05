import { verifyShareToken } from "@/lib/share";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/**
 * Client actions from the Live Client Room (private link, no login).
 * Approve a decision card, or ask for changes (sends a client message into the
 * project room and wakes the Boss so the crew reacts).
 */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const verified = verifyShareToken(token);
  if (!verified) return Response.json({ error: "Invalid link" }, { status: 404 });

  const admin = getAdminSupabase();
  const { data: epochRow } = await admin.from("app_config").select("value").eq("key", `share_epoch_${verified.projectId}`).maybeSingle();
  if ((Number(epochRow?.value ?? 0) || 0) !== verified.epoch) return Response.json({ error: "Link was revoked" }, { status: 410 });

  let body: { cardId?: string; action?: string; note?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  const { cardId, action } = body;
  const note = String(body.note ?? "").slice(0, 500).trim();
  if (!cardId || !["approve", "changes"].includes(action ?? "")) return Response.json({ error: "Bad request" }, { status: 400 });

  const { data: card } = await admin.from("cards").select("id, project_id, title, status").eq("id", cardId).maybeSingle();
  if (!card || card.project_id !== verified.projectId) return Response.json({ error: "Unknown card" }, { status: 404 });
  if (card.status !== "open") return Response.json({ ok: true, status: card.status }); // idempotent

  const { data: proj } = await admin.from("projects").select("agency_id").eq("id", verified.projectId).single();
  if (!proj) return Response.json({ error: "Unknown project" }, { status: 404 });

  const approved = action === "approve";
  await admin.from("cards").update({ status: approved ? "approved" : "revised", decided_at: new Date().toISOString() }).eq("id", cardId);
  await admin.from("events").insert({
    agency_id: proj.agency_id,
    project_id: verified.projectId,
    kind: "message",
    body: approved
      ? `Client approved: ${card.title}${note ? ` - "${note}"` : ""}`
      : `Client asked for changes on: ${card.title}${note ? ` - "${note}"` : " - no note given"}`,
  });

  // wake the boss so the crew reacts to the client's answer
  const { data: boss } = await admin.from("agents").select("id").eq("project_id", verified.projectId).eq("department", "boss").maybeSingle();
  if (boss) {
    const { data: ev } = await admin.from("events").select("id").eq("project_id", verified.projectId).order("id", { ascending: false }).limit(1).single();
    await admin.from("jobs").insert({ kind: "agent_run", payload: { projectId: verified.projectId, agentId: boss.id, triggerEventId: ev?.id ?? null, depth: 0 } });
  }

  return Response.json({ ok: true, status: action === "approve" ? "approved" : "revised" });
}
