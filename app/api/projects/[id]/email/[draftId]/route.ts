import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { executeTool } from "@/lib/connectors/composio";
import { EMAIL_RE, draftHash, dailyCap, dayKey, sentToday, type DraftContent } from "@/lib/vendor-desk";

export const runtime = "nodejs";

/** Approve and send, edit, or dismiss one vendor email draft. Managers only. Only the stored text is ever sent. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; draftId: string }> }) {
  const { id: projectId, draftId } = await params;
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers approve outgoing email" }, { status: 403 });
  const admin = getAdminSupabase();
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "send");

  const { data: row } = await admin.from("memory_items").select("id, agency_id, project_id, title, content").eq("id", draftId).eq("project_id", projectId).maybeSingle();
  const c = row?.content as DraftContent | undefined;
  if (!row || row.agency_id !== member.agency_id || c?.kind !== "email_draft") return NextResponse.json({ error: "Draft not found" }, { status: 404 });
  if (c.status !== "pending") return NextResponse.json({ error: `This draft is already ${c.status}.` }, { status: 409 });

  if (action === "dismiss") {
    await admin.from("memory_items").update({ content: { ...c, status: "dismissed" } }).eq("id", row.id);
    return NextResponse.json({ ok: true, status: "dismissed" });
  }

  if (action === "edit") {
    const to = String(body.to ?? c.to).trim();
    const subject = String(body.subject ?? c.subject).trim().slice(0, 200);
    const text = String(body.body ?? c.body).slice(0, 3000);
    if (!EMAIL_RE.test(to) || !subject || !text.trim()) return NextResponse.json({ error: "Recipient, subject and message are required." }, { status: 400 });
    const hash = await draftHash(to, subject, text);
    await admin.from("memory_items").update({ content: { ...c, to, subject, body: text, hash } }).eq("id", row.id);
    return NextResponse.json({ ok: true, to, subject, body: text, hash });
  }

  if (action !== "send") return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  // The approval must be for the exact words stored now.
  const current = await draftHash(c.to, c.subject, c.body);
  if (!body.hash || body.hash !== current || c.hash !== current) {
    return NextResponse.json({ error: "The draft changed since you looked at it. Review it again.", code: "stale" }, { status: 409 });
  }

  const cap = dailyCap();
  const used = await sentToday(admin, member.agency_id);
  if (used >= cap) return NextResponse.json({ error: `Daily send limit reached (${cap}). Try again tomorrow.`, code: "cap" }, { status: 429 });

  const { data: integ } = await admin.from("integrations").select("id, external_account_id, account_label")
    .eq("agency_id", member.agency_id).eq("provider", "gmail").eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!integ?.external_account_id) return NextResponse.json({ error: "Connect the agency Gmail in Settings first.", code: "no_gmail" }, { status: 400 });

  // Claim the draft so a double click cannot send twice.
  const { data: claimed } = await admin.from("memory_items").update({ content: { ...c, status: "sending" } }).eq("id", row.id).eq("content->>status", "pending").select("id");
  if (!claimed?.length) return NextResponse.json({ error: "This draft is already being sent." }, { status: 409 });

  try {
    const res = await executeTool<Record<string, unknown>>({
      toolSlug: "GMAIL_SEND_EMAIL",
      connectedAccountId: integ.external_account_id,
      userId: member.agency_id,
      args: { recipient_email: c.to, subject: c.subject, body: c.body, is_html: false },
    });
    const r = (res?.response_data ?? res) as Record<string, unknown>;
    const threadId = String(r?.threadId ?? r?.thread_id ?? "");
    const messageId = String(r?.id ?? r?.messageId ?? "");
    const now = new Date().toISOString();
    await admin.from("memory_items").update({ content: { ...c, status: "sent", sent_at: now, thread_id: threadId } }).eq("id", row.id);
    await admin.from("app_config").upsert({ key: dayKey(member.agency_id), value: String(used + 1) });
    await admin.from("memory_items").insert({
      agency_id: member.agency_id, project_id: projectId, type: "note", title: `Sent: ${c.vendor}`.slice(0, 120),
      content: { kind: "send_log", vendor: c.vendor, to: c.to, subject: c.subject, at: now, from: integ.account_label ?? null, by: user.id, draft: row.id, thread_id: threadId, message_id: messageId },
    });
    // Vendor table row.
    const { data: v } = await admin.from("memory_items").select("id, content").eq("project_id", projectId).eq("type", "vendor").ilike("title", c.vendor).maybeSingle();
    const vc = { ...((v?.content as Record<string, unknown>) ?? { name: c.vendor }), status: "availability requested", email: c.to, thread_id: threadId, requested_at: now };
    if (v) await admin.from("memory_items").update({ content: vc }).eq("id", v.id);
    else await admin.from("memory_items").insert({ agency_id: member.agency_id, project_id: projectId, type: "vendor", title: c.vendor, content: vc });
    await admin.from("events").insert({ agency_id: member.agency_id, project_id: projectId, kind: "system", department: "custom", body: `Email sent to ${c.vendor} (${c.to}) after manager approval.` });
    return NextResponse.json({ ok: true, status: "sent", sentToday: used + 1, cap });
  } catch (e) {
    await admin.from("memory_items").update({ content: { ...c, status: "pending" } }).eq("id", row.id);
    return NextResponse.json({ error: "Gmail could not send this. Nothing was sent; try again or reconnect Gmail." , detail: String((e as Error).message).slice(0, 120) }, { status: 502 });
  }
}
