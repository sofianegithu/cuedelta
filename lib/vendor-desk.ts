import type { SupabaseClient } from "@supabase/supabase-js";

export const EMAIL_RE = /^[^\s@<>",;]+@[^\s@<>",;]+\.[a-z]{2,}$/i;
export const DAILY_SEND_CAP = 10;

export interface DraftContent {
  kind: "email_draft";
  vendor: string;
  to: string;
  subject: string;
  body: string;
  status: "pending" | "sending" | "sent" | "dismissed" | "failed";
  hash: string;
  sent_at?: string;
  thread_id?: string;
}

/** Hash of exactly what a person sees: recipient, subject and body. The send route re-checks it against the stored text. */
export async function draftHash(to: string, subject: string, body: string): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify([to.trim().toLowerCase(), subject, body]));
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export const dayKey = (agency: string) => `email_sent_${agency}_${new Date().toISOString().slice(0, 10)}`;

export async function sentToday(admin: SupabaseClient, agency: string): Promise<number> {
  const { data } = await admin.from("app_config").select("value").eq("key", dayKey(agency)).maybeSingle();
  return Number(data?.value ?? 0) || 0;
}

export function dailyCap(): number {
  const n = Number(process.env.EMAIL_DAILY_CAP ?? DAILY_SEND_CAP);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DAILY_SEND_CAP;
}

/** Keep a short plain excerpt of a vendor reply: no quoted history, no links, max 600 chars. Treated as untrusted text everywhere. */
export function cleanReply(text: string): string {
  const lines = String(text ?? "").replace(/\r/g, "").split("\n");
  const out: string[] = [];
  for (const l of lines) {
    if (/^\s*>/.test(l) || /^On .{2,80} wrote:\s*$/i.test(l.trim()) || /^-{2,}\s*(original|forwarded)/i.test(l.trim())) break;
    out.push(l);
  }
  return out.join(" ").replace(/https?:\/\/\S+/g, "[link]").replace(/\s+/g, " ").trim().slice(0, 600);
}

export function readReply(text: string): { availability: "available" | "unavailable" | "unclear"; amount: string | null } {
  const t = text.toLowerCase();
  const no = /(not available|unavailable|fully booked|already booked|can't|cannot|unable to|sorry)/.test(t);
  const yes = /(\bavailable\b|free on|happy to|can do|we can)/.test(t);
  const m = text.match(/(?:[$€£]|USD|EUR|AED|GBP)\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:USD|EUR|AED|GBP)/i);
  return { availability: no ? "unavailable" : yes ? "available" : "unclear", amount: m ? m[0].trim() : null };
}
