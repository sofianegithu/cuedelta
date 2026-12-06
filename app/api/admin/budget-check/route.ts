import { NextResponse } from "next/server";
import { hasDrainSecret } from "@/lib/safe-compare";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

type Level = "70%" | "90%" | "exceeded";
const levelOf = (used: number, budget: number): Level | null => (!budget ? null : used >= budget ? "exceeded" : used >= budget * 0.9 ? "90%" : used >= budget * 0.7 ? "70%" : null);

/**
 * Called by pg_cron every 15 minutes (x-drain-secret). Records each budget threshold once per day or month and,
 * when RESEND_API_KEY and ALERT_EMAIL_FROM are set, emails ALERT_EMAIL_TO (default help@eventech.cloud).
 * Budgets: DAILY_BUDGET_USD and MONTHLY_BUDGET_USD. Unset budgets are skipped.
 */
export async function POST(req: Request) {
  if (!hasDrainSecret(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const admin = getAdminSupabase();
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sum = (rows: { usd: number }[] | null) => (rows ?? []).reduce((a, r) => a + Number(r.usd), 0);
  const [{ data: d }, { data: m }] = await Promise.all([
    admin.rpc("spend_since", { p_since: dayStart.toISOString() }),
    admin.rpc("spend_since", { p_since: monthStart.toISOString() }),
  ]);
  const checks = [
    { scope: "day" as const, period: dayStart.toISOString().slice(0, 10), usd: sum(d), budget: Number(process.env.DAILY_BUDGET_USD ?? 0) },
    { scope: "month" as const, period: monthStart.toISOString().slice(0, 7), usd: sum(m), budget: Number(process.env.MONTHLY_BUDGET_USD ?? 0) },
  ];
  const created: string[] = [];
  for (const c of checks) {
    const level = levelOf(c.usd, c.budget);
    if (!level) continue;
    const { data: row } = await admin
      .from("budget_alerts")
      .upsert({ scope: c.scope, period: c.period, level, usd: c.usd, budget_usd: c.budget }, { onConflict: "scope,period,level", ignoreDuplicates: true })
      .select("id, emailed")
      .maybeSingle();
    if (!row) continue; // already recorded
    created.push(`${c.scope} ${level}`);
    const key = process.env.RESEND_API_KEY;
    const from = process.env.ALERT_EMAIL_FROM;
    if (key && from) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify({
          from,
          to: [process.env.ALERT_EMAIL_TO ?? "help@eventech.cloud"],
          subject: `Cuedelta AI budget ${level} (${c.scope})`,
          text: `AI spend for ${c.scope} ${c.period} is $${c.usd.toFixed(2)} of a $${c.budget.toFixed(2)} budget (${level}).`,
        }),
      });
      if (res.ok) await admin.from("budget_alerts").update({ emailed: true }).eq("id", row.id);
    }
  }
  return NextResponse.json({ ok: true, day_usd: checks[0].usd, month_usd: checks[1].usd, new_alerts: created });
}
