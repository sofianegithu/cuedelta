import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { executeTool } from "@/lib/connectors/composio";
import { cleanReply, readReply } from "@/lib/vendor-desk";

export const runtime = "nodejs";

interface Msg { messageText?: string; sender?: string; messageTimestamp?: string; labelIds?: string[]; preview?: { body?: string } }

/** Manager button: read replies on the threads we started and fill the vendor table. Replies are stored as untrusted excerpts and never wake agents. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers only" }, { status: 403 });
  const admin = getAdminSupabase();
  const { data: proj } = await admin.from("projects").select("agency_id").eq("id", projectId).maybeSingle();
  if (!proj || proj.agency_id !== member.agency_id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: integ } = await admin.from("integrations").select("external_account_id, account_label")
    .eq("agency_id", member.agency_id).eq("provider", "gmail").eq("status", "active").order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!integ?.external_account_id) return NextResponse.json({ error: "Connect the agency Gmail first." }, { status: 400 });

  const { data: vendors } = await admin.from("memory_items").select("id, title, content").eq("project_id", projectId).eq("type", "vendor");
  let updated = 0;
  for (const v of vendors ?? []) {
    const c = v.content as Record<string, unknown>;
    const thread = String(c?.thread_id ?? "");
    if (!thread) continue;
    try {
      const res = await executeTool<Record<string, unknown>>({
        toolSlug: "GMAIL_FETCH_MESSAGE_BY_THREAD_ID", connectedAccountId: integ.external_account_id, userId: member.agency_id, args: { thread_id: thread },
      });
      const list = ((res?.messages ?? (res?.response_data as Record<string, unknown> | undefined)?.messages ?? []) as Msg[]);
      const mine = (integ.account_label ?? "").toLowerCase();
      const replies = list.filter((m) => !(m.labelIds ?? []).includes("SENT") && !(mine && (m.sender ?? "").toLowerCase().includes(mine)));
      const last = replies[replies.length - 1];
      if (!last) continue;
      const excerpt = cleanReply(last.messageText ?? last.preview?.body ?? "");
      if (!excerpt || excerpt === c.untrusted_reply_excerpt) continue;
      const r = readReply(excerpt);
      const status = r.amount ? "quote received" : r.availability === "unavailable" ? "declined" : "reply received - to review";
      await admin.from("memory_items").update({
        content: { ...c, status, availability: r.availability, quote: r.amount, untrusted_reply_excerpt: excerpt, reply_from: String(last.sender ?? "").slice(0, 120), reply_at: last.messageTimestamp ?? null },
      }).eq("id", v.id);
      updated++;
    } catch { /* one thread failing must not stop the rest */ }
  }
  return NextResponse.json({ ok: true, updated });
}
