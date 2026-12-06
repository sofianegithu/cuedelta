import { executeTool } from "./composio";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Test-only switch: with MAIL_STUB=1 nothing leaves the app. Sends are recorded and replies are read from a stub inbox. Never set on live. */
export const mailStub = () => process.env.MAIL_STUB === "1";

export interface MailAccount { connectedAccountId: string; label: string | null }

export async function sendMail(admin: SupabaseClient, agency: string, acct: MailAccount, m: { to: string; subject: string; body: string }): Promise<{ threadId: string; messageId: string }> {
  if (mailStub()) {
    const id = `stub-${crypto.randomUUID().slice(0, 8)}`;
    await admin.from("app_config").upsert({ key: `stub_outbox_${id}`, value: JSON.stringify({ agency, ...m, at: new Date().toISOString() }) });
    return { threadId: id, messageId: id };
  }
  const res = await executeTool<Record<string, unknown>>({
    toolSlug: "GMAIL_SEND_EMAIL", connectedAccountId: acct.connectedAccountId, userId: agency,
    args: { recipient_email: m.to, subject: m.subject, body: m.body, is_html: false },
  });
  const r = (res?.response_data ?? res) as Record<string, unknown>;
  return { threadId: String(r?.threadId ?? r?.thread_id ?? ""), messageId: String(r?.id ?? r?.messageId ?? "") };
}

export interface ThreadMsg { messageText?: string; sender?: string; messageTimestamp?: string; labelIds?: string[]; preview?: { body?: string } }

export async function readThread(admin: SupabaseClient, agency: string, acct: MailAccount, threadId: string): Promise<ThreadMsg[]> {
  if (mailStub()) {
    const { data } = await admin.from("app_config").select("value").eq("key", `stub_reply_${threadId}`).maybeSingle();
    if (!data?.value) return [];
    try { return [JSON.parse(String(data.value))]; } catch { return []; }
  }
  const res = await executeTool<Record<string, unknown>>({
    toolSlug: "GMAIL_FETCH_MESSAGE_BY_THREAD_ID", connectedAccountId: acct.connectedAccountId, userId: agency, args: { thread_id: threadId },
  });
  return (res?.messages ?? (res?.response_data as Record<string, unknown> | undefined)?.messages ?? []) as ThreadMsg[];
}
