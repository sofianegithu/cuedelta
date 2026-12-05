import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { canonicalEmail, domainReceivesMail, isDisposableDomain } from "@/lib/email-guards";
import { hashIp } from "@/lib/guards";

export const runtime = "nodejs";

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})$/;
const MAX_PER_IP_PER_DAY = 3;

/** Public early-access waitlist signup. Dedupes by canonical email, blocks disposable
 *  domains and domains that cannot receive mail, limits 3 signups per IP per day. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 320);
  const agency = String(body.agency ?? "").trim().slice(0, 200);
  const note = String(body.note ?? "").trim().slice(0, 2000);
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "A valid email is required" }, { status: 400 });
  }
  const domain = email.split("@")[1];
  if (isDisposableDomain(domain)) {
    return NextResponse.json({ error: "Please use a permanent email address." }, { status: 400 });
  }
  try {
    if (!(await domainReceivesMail(domain))) {
      return NextResponse.json({ error: "That email domain cannot receive mail. Check for a typo." }, { status: 400 });
    }
  } catch {
    // DNS lookup failed transiently: let the signup through rather than block a real visitor.
  }

  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const admin = getAdminSupabase();
  let ipHash = "";
  try {
    ipHash = await hashIp(ip);
    const { count } = await admin
      .from("signup_log")
      .select("id", { count: "exact", head: true })
      .eq("ip_hash", ipHash)
      .eq("source", "waitlist")
      .gte("created_at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
    if ((count ?? 0) >= MAX_PER_IP_PER_DAY) {
      return NextResponse.json({ error: "Too many signups from this network today. Try again tomorrow." }, { status: 429 });
    }
  } catch {
    // Rate-limit store unavailable: do not block real visitors on infrastructure hiccups.
  }

  const canonical = canonicalEmail(email);
  const { error } = await admin.from("waitlist").upsert(
    {
      email,
      canonical_email: canonical,
      agency,
      note,
      ip_hash: ipHash || null,
      user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300) || null,
    },
    { onConflict: "canonical_email", ignoreDuplicates: true },
  );
  if (error) return NextResponse.json({ error: "Could not add you right now. Try again in a moment." }, { status: 500 });
  // Repeat signup with new details: fill gaps only, never wipe what we already know.
  if (agency || note) {
    if (agency) await admin.from("waitlist").update({ agency }).eq("canonical_email", canonical).eq("agency", "");
    if (note) await admin.from("waitlist").update({ note }).eq("canonical_email", canonical).eq("note", "");
  }
  if (ipHash) {
    await admin.from("signup_log").insert({ ip_hash: ipHash, email_domain: domain, source: "waitlist" }).then(() => {});
  }
  return NextResponse.json({ ok: true });
}
