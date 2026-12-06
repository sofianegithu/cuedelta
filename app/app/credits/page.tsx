import { getSessionContext } from "@/lib/supabase/server";
import { buildLedgerLines } from "@/lib/ledger-view";
import { BillingCard } from "@/components/app/billing-card";

import { LocalTime } from "@/components/app/local-time";
export default async function CreditsPage({ searchParams }: { searchParams: Promise<{ billing?: string }> }) {
  const sp = await searchParams;
  const { supabase, member } = await getSessionContext();
  if (!member) return null;
  if (member.role !== "manager") {
    return <div className="p-10 text-dim text-sm">Credits are visible to managers.</div>;
  }

  const { data: balance } = await supabase
    .from("credit_balances")
    .select("balance")
    .eq("agency_id", member.agency_id)
    .maybeSingle();
  const { data: ledger } = await supabase
    .from("credit_ledger")
    .select("id, kind, amount, balance_after, note, created_at, run_id")
    .eq("agency_id", member.agency_id)
    .order("id", { ascending: false })
    .limit(200);
  const { data: agency } = await supabase.from("agencies").select("plan, plan_status, plan_period_end, stripe_customer_id").eq("id", member.agency_id).single();
  const [{ data: projects }, { data: runs }] = await Promise.all([
    supabase.from("projects").select("id, name, credit_cap").eq("agency_id", member.agency_id).order("created_at", { ascending: false }),
    supabase.from("runs").select("id, project_id, agent_id, credits_charged, created_at").eq("agency_id", member.agency_id),
  ]);
  const usedByProject = new Map<string, number>();
  for (const r of runs ?? []) {
    usedByProject.set(r.project_id, (usedByProject.get(r.project_id) ?? 0) + Number(r.credits_charged ?? 0));
  }

  const { data: agentRows } = await supabase.from("agents").select("id, name").eq("agency_id", member.agency_id);
  const agentName = new Map((agentRows ?? []).map((a) => [a.id, a.name as string]));
  const projName = new Map((projects ?? []).map((p) => [p.id, p.name as string]));
  const runInfo = new Map((runs ?? []).map((r) => [r.id as string, { agent: agentName.get(r.agent_id) ?? "Agent run", project: projName.get(r.project_id) ?? "" }]));
  const { lines, held } = buildLedgerLines((ledger ?? []) as never, (id) => runInfo.get(id));
  const real = Number(balance?.balance ?? 0) + held; // balance shown never includes the temporary hold
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const usedMonth = (runs ?? []).filter((r) => (r.created_at ?? "") >= monthStart).reduce((s, r) => s + Number(r.credits_charged ?? 0), 0);

  return (
    <div className="p-6 md:p-10 max-w-3xl mx-auto w-full">
      <h1 className="font-title text-4xl mb-1">Credits</h1>
      <p className="text-dim text-sm mb-8">You are charged only what each run really costs. 1 cr is roughly one short agent reply.</p>
      <BillingCard plan={agency?.plan ?? "pilot"} status={agency?.plan_status ?? null} periodEnd={agency?.plan_period_end ?? null} hasCustomer={!!agency?.stripe_customer_id} banner={sp.billing ?? null} />
      <div className="panel p-6 mb-8">
        <p className="text-xs text-faint mb-1">Balance</p>
        <p className="font-num text-4xl">{real.toFixed(2)}</p>
        <p className="text-xs text-dim mt-2">{usedMonth.toFixed(2)} cr used this month{held > 0 && <> · {held.toFixed(0)} cr set aside while agents are working (returned when they finish, you pay the real cost)</>}</p>
      </div>
      {(projects ?? []).length > 0 && (
        <>
          <h2 className="text-sm font-medium mb-3">Project usage</h2>
          <div className="space-y-3 mb-8">
            {(projects ?? []).map((p) => {
              const used = usedByProject.get(p.id) ?? 0;
              const cap = p.credit_cap ? Number(p.credit_cap) : null;
              const pct = cap ? Math.min(100, (used / cap) * 100) : null;
              const color = pct !== null && pct >= 90 ? "var(--danger)" : pct !== null && pct >= 75 ? "var(--warn)" : "var(--accent)";
              return (
                <div key={p.id} className="panel p-4">
                  <div className="flex items-center justify-between text-sm mb-2">
                    <span>{p.name}</span>
                    <span className="font-num text-xs text-faint">
                      {used.toFixed(2)} cr{cap ? ` of ${cap}` : " used"}
                      {pct !== null && pct >= 90 && <span className="text-[var(--danger)] ml-2">cap almost reached</span>}
                      {pct !== null && pct >= 75 && pct < 90 && <span className="text-[var(--warn)] ml-2">75% of cap</span>}
                    </span>
                  </div>
                  {cap ? (
                    <div className="h-1.5 rounded-full bg-[var(--panel-raised)] overflow-hidden" role="progressbar"
                      aria-valuenow={Math.round(pct ?? 0)} aria-valuemin={0} aria-valuemax={100} aria-label={`${p.name} credit usage`}>
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
                    </div>
                  ) : (
                    <p className="text-[11px] text-faint">No cap set - agents run until the agency balance runs out.</p>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      <h2 className="text-sm font-medium mb-3">Ledger</h2>
      <ul className="panel divide-y divide-[var(--border)]">
        {lines.slice(0, 50).map((l) => (
          <li key={l.key} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <div className="min-w-0">
              <span>{l.label}</span>
              {l.detail && <span className="text-faint text-xs ml-2">{l.detail}</span>}
              <div className="text-[11px] text-faint"><LocalTime iso={l.when} mode="datetime" /></div>
            </div>
            {l.pending ? (
              <span className="text-xs text-faint whitespace-nowrap">in progress</span>
            ) : (
              <span className={`font-num whitespace-nowrap ${l.amount < 0 ? "text-[var(--danger)]" : "text-[var(--ok)]"}`}>
                {l.amount > 0 ? "+" : ""}{l.amount.toFixed(2)}
              </span>
            )}
          </li>
        ))}
        {lines.length === 0 && <li className="px-4 py-6 text-sm text-faint">No credit activity yet.</li>}
      </ul>
    </div>
  );
}
