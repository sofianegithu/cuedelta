import { notFound } from "next/navigation";
import { verifyShareToken } from "@/lib/share";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { cleanClientProse, clientExcerpt, dedupeSimilar, extractTitle, isInternalChatter } from "@/lib/export/clean.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface MemRow { id: string; type: string; title: string; content: Record<string, unknown> | null; updated_at: string }

function money(n: unknown, currency: unknown): string {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  return `${String(currency ?? "")} ${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`.trim();
}

/** Public read-only client proposal, opened through a share link. */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const verified = verifyShareToken(token);
  if (!verified) notFound();

  const admin = getAdminSupabase();
  const { data: epochRow } = await admin.from("app_config").select("value").eq("key", `share_epoch_${verified.projectId}`).maybeSingle();
  if ((Number(epochRow?.value ?? 0) || 0) !== verified.epoch) notFound(); // link was revoked
  const { data: project } = await admin
    .from("projects")
    .select("id, name, event_type, created_at, agency_id")
    .eq("id", verified.projectId)
    .maybeSingle();
  if (!project) notFound();
  const { data: agency } = await admin.from("agencies").select("name").eq("id", project.agency_id).maybeSingle();
  const agencyName = String(agency?.name ?? "Your agency");

  const [{ data: memory }, { data: outputs }] = await Promise.all([
    admin.from("memory_items").select("id, type, title, content, updated_at").eq("project_id", project.id).order("type").order("title"),
    admin.from("events").select("body, department").eq("project_id", project.id).eq("kind", "agent_output").order("id", { ascending: false }).limit(40),
  ]);
  const items = (memory ?? []) as MemRow[];
  const outs = (outputs ?? []) as { body: string; department: string | null }[];
  const isDebate = (b: string) => /^\s*\[(debate|round)/i.test(b) || /·\s*round\s*\d/i.test(b.slice(0, 40));

  const brief = items.find((m) => m.type === "brief");
  const briefText = String(((brief?.content ?? {}) as Record<string, unknown>).text ?? "");
  const bossOut = outs.find((o) => o.department === "boss" && !isDebate(o.body) && !isInternalChatter(o.body))?.body ?? "";
  const summary = clientExcerpt(bossOut, 500) || clientExcerpt(briefText, 500);
  const creativeBodies = dedupeSimilar(outs.filter((o) => o.department === "creative" && !isDebate(o.body) && !isInternalChatter(o.body)).map((o) => o.body));
  const pitches = creativeBodies.filter((b) => /concept|theme|experience/i.test(b));
  const concepts = (pitches.length ? pitches : creativeBodies)
    .slice(0, 2)
    .map((raw, i) => ({ title: extractTitle(raw, `Concept ${i + 1}`), body: clientExcerpt(raw, 420), recommended: i === 0 }));
  const budgetLines = items.filter((m) => m.type === "budget_line").map((m) => {
    const c = (m.content ?? {}) as Record<string, unknown>;
    const fb = /\(total\s+([0-9][0-9,.]*)\s*([A-Z]{3})\)/i.exec(m.title);
    return {
      id: m.id,
      title: m.title.replace(/\s*\(total[^)]*\)\s*$/i, ""),
      category: String(c.category ?? ""),
      total: c.total != null && Number.isFinite(Number(c.total)) ? Number(c.total) : fb ? Number(fb[1].replace(/[,\s]/g, "")) : null,
      currency: String(c.currency ?? fb?.[2]?.toUpperCase() ?? ""),
      note: c.note ? String(c.note) : "",
    };
  }).filter((l) => l.total == null || l.total > 0); // hide EUR 0 placeholder rows on client surfaces
  const totals = new Map<string, number>();
  for (const l of budgetLines) if (l.total != null && l.currency) totals.set(l.currency, (totals.get(l.currency) ?? 0) + l.total);
  const timeline = items.filter((m) => m.type === "timeline");
  const deliverables = items.filter((m) => (m.content as Record<string, unknown> | null)?.deliverable === true);
  const dateStr = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="max-w-2xl mx-auto px-5 py-12 md:py-16 space-y-12">
        <header>
          <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--accent)] font-semibold mb-4">Proposal</p>
          <h1 className="font-title text-4xl md:text-5xl leading-tight mb-3">{project.name}</h1>
          <p className="text-sm text-dim capitalize">{String(project.event_type ?? "event").replaceAll("_", " ")}</p>
          <p className="text-xs text-faint mt-5">Prepared by {agencyName} · {dateStr}</p>
        </header>

        {summary && (
          <section>
            <h2 className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">Summary</h2>
            <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{summary.slice(0, 2000)}</p>
          </section>
        )}

        {concepts.length > 0 && (
          <section>
            <h2 className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">{concepts.length > 1 ? "Concepts" : "Concept"}</h2>
            <div className="space-y-5">
              {concepts.map((c, i) => (
                <article key={i} className="panel hairline rounded-2xl p-5">
                  <p className="text-sm font-semibold mb-1">{c.title}{c.recommended && <span className="text-[10px] uppercase tracking-wide text-[var(--accent)] font-semibold ml-2">Recommended</span>}</p>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{c.body}</p>
                </article>
              ))}
            </div>
          </section>
        )}

        {budgetLines.length > 0 && (
          <section>
            <h2 className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">Budget</h2>
            <div className="panel hairline rounded-2xl overflow-hidden">
              <table className="w-full text-sm">
                <tbody>
                  {budgetLines.map((l, i) => (
                    <tr key={l.id} className={i % 2 === 1 ? "bg-[var(--panel-raised)]/60" : ""}>
                      <td className="px-4 py-2.5">{l.title}</td>
                      <td className="px-4 py-2.5 text-dim capitalize hidden sm:table-cell">{l.category}</td>
                      <td className="px-4 py-2.5 text-right font-num">{money(l.total, l.currency)}</td>
                    </tr>
                  ))}
                  {[...totals.entries()].map(([cur, sum]) => (
                    <tr key={cur} className="border-t border-[var(--border-strong)]">
                      <td className="px-4 py-3 font-semibold">Total</td>
                      <td className="hidden sm:table-cell" />
                      <td className="px-4 py-3 text-right font-num font-semibold text-[var(--accent)]">{money(sum, cur)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {budgetLines.some((l) => l.note) && (
              <ul className="mt-3 space-y-1">
                {budgetLines.filter((l) => l.note).map((l) => (
                  <li key={l.id} className="text-xs text-dim">· {l.note}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        {timeline.length > 0 && (
          <section>
            <h2 className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">Run of show</h2>
            <ol className="space-y-3">
              {timeline.map((t, i) => (
                <li key={t.id} className="flex gap-4">
                  <span className="font-num text-[var(--accent)] text-sm font-semibold w-7 shrink-0 pt-0.5">{String(i + 1).padStart(2, "0")}</span>
                  <div>
                    <p className="text-sm font-medium">{t.title}</p>
                    {(() => {
                      const c = (t.content ?? {}) as Record<string, unknown>;
                      const d = String(c.detail ?? c.text ?? [c.time, c.owner].filter(Boolean).join(" - ") ?? "");
                      return d ? <p className="text-xs text-dim mt-0.5">{d}</p> : null;
                    })()}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {deliverables.length > 0 && (
          <section>
            <h2 className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">Deliverables</h2>
            <ul className="space-y-2">
              {deliverables.map((m) => (
                <li key={m.id} className="panel hairline rounded-xl px-4 py-3 text-sm">{m.title}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="panel hairline rounded-2xl p-5">
          <h2 className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mb-3">Next steps</h2>
          <ol className="space-y-2 text-sm list-decimal list-inside text-dim">
            <li>Review this proposal and share your feedback with {agencyName}.</li>
            <li>Confirm the concept and budget so planning can be locked.</li>
            <li>{agencyName} finalizes the run of show and vendor bookings after approval.</li>
          </ol>
        </section>

        <footer className="pt-6 border-t border-[var(--border)] text-xs text-faint">
          Read-only proposal shared by {agencyName}. Powered by Cuedelta, built by Eventech LLC.
        </footer>
      </div>
    </main>
  );
}
