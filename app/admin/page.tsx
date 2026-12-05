import Link from "next/link";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { loadDashboard, type Dashboard } from "@/lib/admin-data";

export const dynamic = "force-dynamic";

const usd = (n: number, d = 2) => `$${n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const num = (n: number) => n.toLocaleString("en-US");
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "0%");
const PROVIDER: Record<string, string> = { cfai: "Workers AI", deepseek: "DeepSeek", openrouter: "OpenRouter", nvidia: "NVIDIA", unknown: "Unknown" };
const LEVEL_COLOR: Record<string, string> = { ok: "var(--ok)", "70%": "var(--warn)", "90%": "var(--warn)", exceeded: "var(--danger)", unset: "var(--text-faint)" };
const STATE_COLOR: Record<string, string> = { ok: "var(--ok)", warn: "var(--warn)", down: "var(--danger)", off: "var(--text-faint)" };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <div className="flex items-baseline justify-between mb-3">
        <h2 className="font-num text-[11px] uppercase tracking-widest text-faint">{title}</h2>
        {hint && <p className="text-xs text-faint">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="panel p-4 min-w-0">
      <p className="text-xs text-faint mb-1">{label}</p>
      <p className="font-num text-2xl truncate" style={color ? { color } : undefined}>{value}</p>
      {sub && <p className="text-xs text-dim mt-1">{sub}</p>}
    </div>
  );
}
function Bars({ data, label }: { data: Record<string, number>; label: string }) {
  const entries = Object.entries(data);
  const max = Math.max(1, ...entries.map(([, v]) => v));
  return (
    <div role="img" aria-label={label} className="flex items-end gap-1 h-24">
      {entries.map(([k, v]) => (
        <div key={k} className="flex-1 flex flex-col justify-end h-full group" title={`${k}: ${v}`}>
          <div className="rounded-sm" style={{ height: `${Math.max(v ? 6 : 2, (v / max) * 100)}%`, background: v ? "var(--accent)" : "var(--border-strong)" }} />
        </div>
      ))}
    </div>
  );
}
function Meter({ used, total, color }: { used: number; total: number; color?: string }) {
  const p = total ? Math.min(100, (used / total) * 100) : 0;
  return <div className="h-2 rounded-full bg-[var(--panel-raised)] overflow-hidden"><div className="h-full rounded-full" style={{ width: `${p}%`, background: color ?? "var(--accent)" }} /></div>;
}
function Row({ cols, head }: { cols: (string | React.ReactNode)[]; head?: boolean }) {
  return (
    <div className={`grid gap-2 px-4 py-2.5 text-sm items-center ${head ? "text-xs text-faint font-num uppercase tracking-wider" : "border-t border-[var(--border)]"}`} style={{ gridTemplateColumns: `minmax(5.5rem, 1.4fr) repeat(${cols.length - 1}, minmax(max-content, 1fr))` }}>
      {cols.map((c, i) => <div key={i} className={i ? "text-right font-num whitespace-nowrap" : "truncate"}>{c}</div>)}
    </div>
  );
}

export default async function AdminPage() {
  const d: Dashboard = await loadDashboard(getAdminSupabase());
  const cap = d.capacity;
  const provs = Object.entries(d.usage.prov).sort((a, b) => b[1].usd - a[1].usd);
  const signupDays = Object.values(d.signups.perDay);
  const m = d.marketing;
  const planOrder = ["pilot", "studio", "agency"];
  const plans = Object.entries(d.plans).sort((a, b) => planOrder.indexOf(a[0]) - planOrder.indexOf(b[0]));

  return (
    <main id="main" className="px-4 md:px-8 py-6 max-w-6xl mx-auto w-full">
      <div className="flex items-baseline justify-between mb-6 gap-3">
        <h1 className="font-title text-3xl md:text-4xl">Platform</h1>
        <p className="text-xs text-faint font-num">{new Date(d.generatedAt).toUTCString().slice(5, 22)} UTC</p>
      </div>

      <Section title="Overview">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat label="Workspaces" value={num(d.totalAgencies)} sub={`${d.signups.total14} new in 14 days`} />
          <Link href="/admin/waitlist" className="block hover:opacity-80 transition"><Stat label="Waitlist" value={num(d.signups.waitlist)} /></Link>
          <Stat label="Spend today" value={usd(cap.today.usd, 4)} sub={cap.today.budget ? `budget ${usd(cap.today.budget)} (${cap.today.level})` : "no daily budget set"} color={LEVEL_COLOR[cap.today.level]} />
          <Stat label="Spend this month" value={usd(cap.month.usd, 4)} sub={cap.month.budget ? `budget ${usd(cap.month.budget)} (${cap.month.level})` : "no monthly budget set"} color={LEVEL_COLOR[cap.month.level]} />
        </div>
      </Section>

      <div className="grid md:grid-cols-2 gap-x-6">
        <Section title="Signups per day" hint="last 14 days">
          <div className="panel p-4"><Bars data={d.signups.perDay} label="Signups per day" />
            <p className="text-xs text-dim mt-3 font-num">{signupDays.reduce((a, b) => a + b, 0)} total, best day {Math.max(...signupDays)}</p></div>
        </Section>
        <Section title="Signup sources" hint="first touch">
          <div className="panel">
            {Object.keys(d.signups.sources).length === 0 && <p className="p-4 text-sm text-dim">No signups tracked yet.</p>}
            {Object.entries(d.signups.sources).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([s, n], i) => (
              <Row key={s} cols={[s, String(n)]} head={false} />
            ))}
          </div>
        </Section>
      </div>

      <div className="grid md:grid-cols-2 gap-x-6">
        <Section title="Users by plan">
          <div className="panel">
            {plans.map(([p, n]) => <Row key={p} cols={[p, String(n), pct(n, d.totalAgencies)]} />)}
            {plans.length === 0 && <p className="p-4 text-sm text-dim">No workspaces yet.</p>}
          </div>
        </Section>
        <Section title="Capacity" hint="Workers AI free allocation, UTC day">
          <div className="panel p-4">
            <div className="flex justify-between text-sm mb-2"><span>Neurons used</span><span className="font-num">{num(cap.cfai_free_neurons.used)} / {num(cap.cfai_free_neurons.allowance)}</span></div>
            <Meter used={cap.cfai_free_neurons.used} total={cap.cfai_free_neurons.allowance} color={cap.cfai_free_neurons.used > cap.cfai_free_neurons.allowance * 0.8 ? "var(--warn)" : undefined} />
            <p className="text-xs text-dim mt-3">Above 80% the Free plan moves to the paid-provider fallback.</p>
          </div>
        </Section>
      </div>

      <Section title="Usage and cost by provider" hint="last 30 days">
        <div className="panel overflow-x-auto">
          <Row head cols={["Provider", "Runs", "Tokens", "Cost", "Failed"]} />
          {provs.map(([p, a]) => <Row key={p} cols={[PROVIDER[p] ?? p, num(a.runs), num(a.tokens), usd(a.usd, 4), pct(a.failed, a.runs)]} />)}
          {provs.length === 0 && <p className="p-4 text-sm text-dim">No runs yet.</p>}
          {provs.length > 0 && <Row cols={["Total", num(d.usage.total.runs), num(d.usage.total.tokens), usd(d.usage.total.usd, 4), ""]} />}
        </div>
        <div className="panel p-4 mt-3"><p className="text-xs text-faint mb-2">Runs per day</p><Bars data={d.usage.runsPerDay} label="Runs per day" /></div>
      </Section>

      <div className="grid md:grid-cols-2 gap-x-6">
        <Section title="Budget alerts" hint="newest first">
          <div className="panel">
            {d.alerts.length === 0 && <p className="p-4 text-sm text-dim">No alerts. Set DAILY_BUDGET_USD / MONTHLY_BUDGET_USD to enable.</p>}
            {d.alerts.map((a) => <Row key={`${a.scope}${a.period}${a.level}`} cols={[`${a.scope} ${a.period}`, a.level, usd(Number(a.usd), 2)]} />)}
          </div>
        </Section>
        <Section title="Provider and connector health">
          <div className="panel">
            {d.health.map((h) => (
              <div key={h.name} className="flex items-center gap-3 px-4 py-2.5 text-sm border-t first:border-t-0 border-[var(--border)]">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: STATE_COLOR[h.state] }} aria-label={h.state} />
                <span className="min-w-0 flex-1 truncate">{h.name}</span>
                <span className="text-xs text-dim truncate text-right">{h.detail}{h.ms !== undefined ? ` · ${h.ms}ms` : ""}</span>
              </div>
            ))}
            {Object.entries(d.connectors).map(([p, st]) => (
              <div key={p} className="flex items-center gap-3 px-4 py-2.5 text-sm border-t border-[var(--border)]">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: st.error ? "var(--warn)" : "var(--ok)" }} />
                <span className="flex-1 capitalize">{p} connections</span>
                <span className="text-xs text-dim font-num">{Object.entries(st).map(([k, v]) => `${v} ${k}`).join(", ")}</span>
              </div>
            ))}
          </div>
        </Section>
      </div>

      <Section title="Stripe" hint={d.stripe ? `${d.stripe.mode} mode, last 30 days` : undefined}>
        {d.stripe ? (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Stat label="MRR" value={usd(d.stripe.mrr, 0)} sub={`${d.stripe.active} active subscriptions`} />
            <Stat label="Gross revenue" value={usd(d.stripe.gross30, 2)} sub={`${d.stripe.charges30} charges, ${d.stripe.currency}`} />
            <Stat label="Refunded" value={usd(d.stripe.refunded30, 2)} />
            <Stat label="Canceled / past due" value={`${d.stripe.canceled} / ${d.stripe.pastDue}`} />
          </div>
        ) : <div className="panel p-4 text-sm text-dim">Stripe is not configured on this deployment.</div>}
      </Section>

      <Section title="Email marketing" hint="last 30 days, written by the email agent">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-3">
          <Stat label="Sent" value={num(m.sent30)} sub={`${m.sent7} in 7d, ${m.sent1} in 24h`} />
          <Stat label="Replies" value={num(m.replied)} sub={`${pct(m.replied, m.sent30)} reply rate`} />
          <Stat label="Positive" value={num(m.positive)} />
          <Stat label="Bounces" value={num(m.bounced)} sub={pct(m.bounced, m.sent30)} color={m.sent30 && m.bounced / m.sent30 > 0.05 ? "var(--danger)" : undefined} />
          <Stat label="Opt-outs" value={num(m.optedOut)} sub={pct(m.optedOut, m.sent30)} />
        </div>
        <div className="panel overflow-x-auto">
          <Row head cols={["Campaign", "Sent", "Replies", "Bounces", "Opt-outs"]} />
          {m.campaigns.map(([c, a]) => <Row key={c} cols={[c, num(a.sent), num(a.replied), num(a.bounced), num(a.optedOut)]} />)}
          {m.campaigns.length === 0 && <p className="p-4 text-sm text-dim">No marketing emails recorded yet.</p>}
        </div>
      </Section>
    </main>
  );
}
