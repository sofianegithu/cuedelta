import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { expandBudgetItems } from "@/lib/export/budget.js";
import { cleanClientProse, conceptExcerpt, primaryConcept, briefFacts, dedupeSimilar, extractTitle, isInternalChatter } from "@/lib/export/clean.js";
import { PackApprove } from "./pack-approve";

export const dynamic = "force-dynamic";
export const metadata = { title: "Proposal pack" };

interface MemItem { id: string; type: string; title: string; content: Record<string, unknown> | null; updated_at: string }

const money = (n: number, cur: string) => {
  if (n >= 1000 && n % 1000 === 0) return `${cur} ${n / 1000}k`;
  return `${cur} ${n.toLocaleString("en-US")}`;
};

function quoteStatus(s: string): { label: string; cls: string } {
  const t = s.toLowerCase();
  if (/quote (in|received)|in hand|quoted/.test(t)) return { label: "quote in", cls: "text-emerald-700" };
  if (/request|asked|pending|waiting/.test(t)) return { label: "requested", cls: "text-amber-700" };
  return { label: "shortlist", cls: "text-dim" };
}

export default async function PackPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member) notFound();
  const { data: project } = await supabase.from("projects").select("id, name, event_type, agency_id").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data: agency } = await supabase.from("agencies").select("name").eq("id", project.agency_id).maybeSingle();

  const [{ data: memory }, { data: outputs }] = await Promise.all([
    supabase.from("memory_items").select("id, type, title, content, updated_at").eq("project_id", id).order("updated_at", { ascending: false }).limit(200),
    supabase.from("events").select("body, department").eq("project_id", id).eq("kind", "agent_output").order("id", { ascending: false }).limit(40),
  ]);
  const items = (memory ?? []) as MemItem[];

  // Version + approval state live in app_config (no tables). Bump when quotes change.
  const admin = getAdminSupabase();
  const vendorStamp = items.filter((m) => m.type === "vendor").map((m) => `${m.id}:${m.updated_at}`).join("|");
  const vendorHash = String([...vendorStamp].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7));
  const { data: cfgRows } = await admin.from("app_config").select("key, value").in("key", [`pack_hash_${id}`, `pack_version_${id}`, `pack_approved_${id}`]);
  const cfg = new Map((cfgRows ?? []).map((r: { key: string; value: string }) => [r.key, r.value]));
  const storedHash = cfg.get(`pack_hash_${id}`) ?? "";
  let version = Number(cfg.get(`pack_version_${id}`) ?? "1") || 1;
  if (storedHash && storedHash !== vendorHash) version += 1;
  if (storedHash !== vendorHash) {
    await admin.from("app_config").upsert([
      { key: `pack_hash_${id}`, value: vendorHash },
      { key: `pack_version_${id}`, value: String(version) },
    ]);
  }
  const approvedRaw = cfg.get(`pack_approved_${id}`) ?? "";
  const approvedVersion = Number(approvedRaw.split(":")[0] ?? "0") || 0;
  const approvedCurrent = approvedVersion >= version;

  const brief = items.find((m) => m.type === "brief");
  const briefText = String(((brief?.content ?? {}) as Record<string, unknown>).text ?? "");
  const client = /client:\s*([^.\n]+)/i.exec(briefText)?.[1]?.trim() ?? "";

  const isDebate = (b: string) => /^\s*\[(debate|round)/i.test(b) || /·\s*round\s*\d/i.test(b.slice(0, 40));
  const creativeBodies = dedupeSimilar((outputs ?? []).filter((o) => o.department === "creative" && !isDebate(o.body) && !isInternalChatter(o.body)).map((o) => o.body as string));
  const pitches = creativeBodies.filter((b) => /concept|theme|experience/i.test(b));
  const conceptRaw = (pitches.length ? pitches : creativeBodies)[0] ?? "";
  const concept = primaryConcept(items, 300) ?? (conceptRaw
    ? { title: extractTitle(conceptRaw, "Concept"), body: conceptExcerpt(conceptRaw, 300) }
    : null);

  const budgetLines = expandBudgetItems(items.filter((m) => m.type === "budget_line"));
  const currency = budgetLines[0]?.currency ?? "";
  const total = budgetLines.reduce((a, l) => a + (l.total ?? 0), 0);
  const byCat = new Map<string, number>();
  for (const l of budgetLines) byCat.set(l.category || "Other", (byCat.get(l.category || "Other") ?? 0) + (l.total ?? 0));
  const catRows = [...byCat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);

  const vendors: { name: string; role: string; status: { label: string; cls: string } }[] = [];
  for (const m of items.filter((m) => m.type === "vendor")) {
    const c = (m.content ?? {}) as Record<string, unknown>;
    if (Array.isArray(c.candidates)) {
      for (const v of c.candidates as { name?: string; status?: string }[]) {
        vendors.push({ name: String(v.name ?? ""), role: /candidates/i.test(m.title) ? m.title.trim().split(/\s+/)[0] : m.title.split(/[—-]/)[0].trim(), status: quoteStatus(String(v.status ?? "")) });
      }
    } else {
      vendors.push({ name: cleanClientProse(m.title).split(/[—-]/)[0].trim(), role: String(c.role ?? c.category ?? ""), status: quoteStatus(String(c.status ?? "")) });
    }
    if (vendors.length >= 8) break;
  }

  const missing: string[] = [];
  if (!concept) missing.push("a concept");
  if (!budgetLines.length) missing.push("a budget");
  if (!items.some((m) => m.type === "timeline")) missing.push("a run of show");
  if (!vendors.length) missing.push("vendors");

  const dateStr = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const facts = briefFacts(briefText);
  const gradSeed = [...(concept?.title ?? project.name)].reduce((a, c) => a + c.charCodeAt(0), 0);
  const hue = (gradSeed * 47) % 360;

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-10">
        <Link href={`/app/projects/${id}/output`} className="text-xs text-dim hover:text-[var(--text)]">← Output</Link>
        <p className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mt-6 mb-2">Pitch pack · v{version} {approvedCurrent && <span className="text-emerald-700 normal-case tracking-normal">· approved</span>}</p>
        <h1 className="font-title text-4xl md:text-5xl tracking-[-0.02em]">Proposal pack, ready for approval</h1>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-8 items-stretch">
          {/* 1 Cover */}
          <section className="rounded-2xl bg-neutral-900 text-neutral-100 p-6 flex flex-col min-h-[22rem]">
            <p className="text-[10px] uppercase tracking-[0.18em] text-neutral-400">{agency?.name ?? "Agency"} · Proposal</p>
            <h2 className="font-title text-4xl leading-[1.05] mt-auto">{project.name}</h2>
            {(facts.date || facts.place || facts.guests) && (
              <dl className="mt-5 space-y-1 text-xs text-neutral-300">
                {facts.date && <div className="flex gap-2"><dt className="w-14 text-neutral-500">Date</dt><dd>{facts.date}</dd></div>}
                {facts.place && <div className="flex gap-2"><dt className="w-14 text-neutral-500">Where</dt><dd>{facts.place}</dd></div>}
                {facts.guests && <div className="flex gap-2"><dt className="w-14 text-neutral-500">Guests</dt><dd>{facts.guests}</dd></div>}
              </dl>
            )}
            <p className="text-xs text-neutral-400 mt-4">Prepared {client ? `for ${client} ` : ""}{dateStr}</p>
            <p className="text-[10px] text-neutral-500 mt-6">1</p>
          </section>

          {/* 2 Concept */}
          <section className="panel hairline rounded-2xl p-6 flex flex-col min-h-[22rem]">
            <p className="text-[10px] uppercase tracking-[0.18em] text-faint">Concept</p>
            <h2 className="text-xl font-semibold mt-1.5">{concept?.title ?? "In drafting"}</h2>
            <div className="rounded-xl h-28 mt-4" style={{ background: `linear-gradient(120deg, hsl(${hue} 80% 62%), hsl(${(hue + 70) % 360} 70% 55%))` }} aria-hidden />
            {concept && <p className="text-sm text-dim mt-4 leading-relaxed">{concept.body}</p>}
            <p className="text-[10px] text-faint mt-auto pt-4">2</p>
          </section>

          {/* 3 Budget */}
          <section className="panel hairline rounded-2xl p-6 flex flex-col min-h-[22rem]">
            <p className="text-[10px] uppercase tracking-[0.18em] text-faint">Budget</p>
            <h2 className="font-num text-3xl font-semibold mt-1.5">{total > 0 ? money(total, currency) : "Drafting"}</h2>
            <ul className="mt-4 divide-y divide-[var(--border)] text-sm">
              {catRows.map(([cat, v]) => (
                <li key={cat} className="flex justify-between py-2"><span>{cat}</span><span className="font-num">{money(v, currency).replace(`${currency} `, "")}</span></li>
              ))}
            </ul>
            <p className="text-[10px] text-faint mt-auto pt-4">3</p>
          </section>

          {/* 4 Vendors */}
          <section className="panel hairline rounded-2xl p-6 flex flex-col min-h-[22rem]">
            <p className="text-[10px] uppercase tracking-[0.18em] text-faint">Vendors</p>
            <h2 className="text-xl font-semibold mt-1.5">Shortlist</h2>
            {vendors.length === 0 ? (
              <p className="text-sm text-dim mt-4">No vendors shortlisted yet. The crew adds them as quotes come in.</p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--border)] text-sm">
                {vendors.slice(0, 7).map((v, i) => (
                  <li key={i} className="flex justify-between gap-3 py-2">
                    <span>{v.role ? `${v.role}: ` : ""}{v.name}</span>
                    <span className={`shrink-0 ${v.status.cls}`}>{v.status.label}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[10px] text-faint mt-auto pt-4">4</p>
          </section>
        </div>

        <div className="grid md:grid-cols-3 gap-4 mt-6">
          <div className="panel hairline rounded-2xl p-5">
            <h3 className="font-semibold text-sm">What the crew assembled</h3>
            <p className="text-sm text-dim mt-2 leading-relaxed">Concept, budget breakdown, run of show and vendor shortlist, all from one project memory. Same numbers on every page.</p>
          </div>
          <div className="panel hairline rounded-2xl p-5">
            <h3 className="font-semibold text-sm">Real quotes, not guesses</h3>
            <p className="text-sm text-dim mt-2 leading-relaxed">Vendors show their quote status. When a quote changes, the pack re-issues itself as v{version + 1} and the budget updates.</p>
          </div>
          <div className="panel hairline rounded-2xl p-5">
            <h3 className="font-semibold text-sm">Nothing leaves without you</h3>
            <PackApprove projectId={id} version={version} approvedCurrent={approvedCurrent} missing={missing} />
            <p className="text-xs text-faint mt-3">Approving marks this version ready and gives you the client link to send. No email goes out by itself.</p>
          </div>
        </div>
      </div>
    </main>
  );
}
