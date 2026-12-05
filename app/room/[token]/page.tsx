import { notFound } from "next/navigation";
import { verifyShareToken } from "@/lib/share";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { clientExcerpt, isInternalChatter } from "@/lib/export/clean.js";
import { expandBudgetItems } from "@/lib/export/budget.js";
import { RoomDecisions } from "./room-decisions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface MemRow { id: string; type: string; title: string; content: Record<string, unknown> | null; updated_at: string }

function money(n: number, currency: string): string {
  return `${currency} ${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

function shortMoney(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(Math.round(n));
}

/** Find the event date in the brief, e.g. "17 Oct 2026" or "October 17, 2026". */
function findEventDate(text: string): Date | null {
  const m = /\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})\b/i.exec(text)
    ?? /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(text);
  if (!m) return null;
  const d = /^\d/.test(m[1]) ? new Date(`${m[2]} ${m[1]}, ${m[3]}`) : new Date(`${m[1]} ${m[2]}, ${m[3]}`);
  return Number.isFinite(d.getTime()) ? d : null;
}

/** Live Client Room: the client's private always-current view. No login. */
export default async function ClientRoomPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const verified = verifyShareToken(token);
  if (!verified) notFound();

  const admin = getAdminSupabase();
  const { data: epochRow } = await admin.from("app_config").select("value").eq("key", `share_epoch_${verified.projectId}`).maybeSingle();
  if ((Number(epochRow?.value ?? 0) || 0) !== verified.epoch) notFound();

  const { data: project } = await admin.from("projects").select("id, name, event_type, agency_id").eq("id", verified.projectId).maybeSingle();
  if (!project) notFound();
  const { data: agency } = await admin.from("agencies").select("name").eq("id", project.agency_id).maybeSingle();

  const [{ data: memory }, { data: cards }, { data: recent }] = await Promise.all([
    admin.from("memory_items").select("id, type, title, content, updated_at").eq("project_id", project.id).order("updated_at", { ascending: false }),
    admin.from("cards").select("id, kind, title, body, recommendation, status, department, created_at").eq("project_id", project.id).order("created_at", { ascending: false }).limit(50),
    admin.from("events").select("id, kind, body, department, created_at").eq("project_id", project.id).in("kind", ["memory_change", "message", "agent_output"]).order("id", { ascending: false }).limit(60),
  ]);

  const items = (memory ?? []) as MemRow[];
  const brief = items.find((m) => m.type === "brief");
  const briefText = String(((brief?.content ?? {}) as Record<string, unknown>).text ?? "");
  const eventDate = findEventDate(briefText);
  const daysToShow = eventDate ? Math.ceil((eventDate.getTime() - Date.now()) / 86400000) : null;

  const budgetLines = expandBudgetItems(items.filter((m) => m.type === "budget_line"))
    .map((l) => ({ ...l, category: l.category || "Other" }));
  const currency = budgetLines[0]?.currency ?? "";
  const byCat = new Map<string, number>();
  for (const l of budgetLines) byCat.set(l.category, (byCat.get(l.category) ?? 0) + (l.total ?? 0));
  const budgetTotal = [...byCat.values()].reduce((a, b) => a + b, 0);
  const catRows = [...byCat.entries()].sort((a, b) => b[1] - a[1]);

  const openCards = (cards ?? []).filter((c) => c.status === "open" && c.kind === "decision");
  const doneCards = (cards ?? []).filter((c) => c.status === "approved");

  const milestone = (t: string) => t.replace(/^(external action|approved|decision)\s*:\s*/i, "").replace(/^send\s+/i, "Send ").replace(/\s+/g, " ").trim();
  // Client-safe activity only: budget, run-of-show and brief changes, in plain language, no agent names,
  // no internal notes, feedback drafts or unsent messages.
  const weekAgo = Date.now() - 7 * 86400000;
  const SAFE_LABEL: Record<string, string> = { budget_line: "Budget updated", timeline: "Run of show updated", brief: "Brief updated" };
  const seenAct = new Set<string>();
  const activity: { id: string; text: string }[] = [];
  for (const e of recent ?? []) {
    if (e.kind !== "memory_change" || new Date(e.created_at).getTime() <= weekAgo) continue;
    const legacy = /^(\w+)\s+"([^"]+)"/.exec(e.body);
    const type = legacy?.[1] ?? "";
    const label = SAFE_LABEL[type];
    if (!label) continue;
    const subject = legacy?.[2] ? legacy[2].replace(/\s*\(total[^)]*\)\s*$/i, "") : "";
    const text = subject && subject.length < 90 && !isInternalChatter(subject) ? `${label}: ${subject}` : label;
    if (seenAct.has(text)) continue;
    seenAct.add(text);
    activity.push({ id: String(e.id), text });
    if (activity.length >= 6) break;
  }
  for (const c of doneCards.slice(0, 3)) activity.unshift({ id: `c-${c.id}`, text: `Decision approved: ${milestone(String(c.title))}` });
  activity.splice(6);

  const updatedMin = Math.max(1, Math.round((Date.now() - new Date((recent ?? [])[0]?.created_at ?? Date.now()).getTime()) / 60000));
  const updatedLabel = updatedMin < 60 ? `${updatedMin} min ago` : updatedMin < 1440 ? `${Math.round(updatedMin / 60)} h ago` : `${Math.round(updatedMin / 1440)} d ago`;

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="max-w-5xl mx-auto px-5 py-10 md:py-14">
        <p className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-4">Live client room · Private link · No login</p>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <h1 className="font-title text-4xl md:text-5xl">{project.name}</h1>
          <div className="text-right">
            <p className="text-xs text-dim flex items-center gap-1.5 justify-end">
              <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" aria-hidden /> Live, updated {updatedLabel}
            </p>
            <p className="text-xs text-faint mt-1">Shared by {agency?.name ?? "your agency"}</p>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4 items-start">
          {/* Budget */}
          <section className="panel hairline rounded-2xl p-5">
            <h2 className="text-sm font-semibold mb-3">Budget</h2>
            {budgetTotal > 0 ? (
              <>
                <p className="font-num text-4xl tracking-tight mb-1">{currency} {shortMoney(budgetTotal)}</p>
                <p className="text-xs text-dim mb-4">current estimate</p>
                <div className="flex h-2 rounded-full overflow-hidden mb-2 bg-[var(--panel-raised)]">
                  {catRows.map(([cat, v], i) => (
                    <div key={cat} style={{ width: `${(v / budgetTotal) * 100}%`, opacity: 1 - i * 0.18 }} className="bg-[var(--accent)]" />
                  ))}
                </div>
                <ul className="mt-4 divide-y divide-[var(--border)]">
                  {catRows.map(([cat, v]) => (
                    <li key={cat} className="flex justify-between py-2.5 text-sm">
                      <span>{cat}</span>
                      <span className="font-num">{v.toLocaleString("en-US")}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="text-sm text-dim">The budget is being drafted. It appears here the moment the crew saves it.</p>
            )}
          </section>

          {/* Decisions */}
          <section className="panel hairline rounded-2xl p-5">
            <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
              Needs your decision
              {openCards.length > 0 && <span className="text-[10px] font-num bg-[var(--accent-soft)] text-[var(--accent)] rounded-full px-2 py-0.5">{openCards.length}</span>}
            </h2>
            <RoomDecisions
              token={token}
              cards={openCards.map((c) => ({
                id: c.id as string,
                title: milestone(String(c.title)),
                context: clientExcerpt(String(/^opt-\d+$/.test(String(c.recommendation ?? "")) ? c.body ?? "" : c.recommendation ?? c.body ?? ""), 200),
                dept: String(c.department ?? "crew"),
              }))}
            />
            <p className="text-[11px] text-faint mt-4">Your answer goes straight to the crew. Budget and run-of-show update themselves.</p>
          </section>

          {/* Where we are */}
          <section className="panel hairline rounded-2xl p-5">
            <h2 className="text-sm font-semibold mb-3">Where we are</h2>
            {daysToShow != null && daysToShow >= 0 && (
              <p className="text-sm mb-4">Show day in <span className="font-num font-semibold">{daysToShow} day{daysToShow === 1 ? "" : "s"}</span></p>
            )}
            {doneCards.length > 0 && (
              <ul className="space-y-1.5 mb-5">
                {doneCards.slice(0, 5).map((c) => (
                  <li key={c.id} className="text-sm flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 mt-1.5 shrink-0" aria-hidden />
                    <span>{milestone(String(c.title))} <span className="text-dim">done</span></span>
                  </li>
                ))}
                {openCards.slice(0, 3).map((c) => (
                  <li key={c.id} className="text-sm flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-1.5 shrink-0" aria-hidden />
                    <span>{milestone(String(c.title))} <span className="text-dim">waiting on you</span></span>
                  </li>
                ))}
              </ul>
            )}
            <h3 className="text-[11px] uppercase tracking-wide text-faint font-semibold mb-2">This week</h3>
            {activity.length === 0 ? (
              <p className="text-sm text-dim">No updates yet this week.</p>
            ) : (
              <ul className="space-y-2.5">
                {activity.map((a) => (
                  <li key={a.id} className="text-sm">
                    <span className="text-dim">{a.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <footer className="mt-12 pt-6 border-t border-[var(--border)] text-xs text-faint">
          Private live view shared by {agency?.name ?? "your agency"}. Powered by Cuedelta, built by Eventech LLC.
        </footer>
      </div>
    </main>
  );
}
