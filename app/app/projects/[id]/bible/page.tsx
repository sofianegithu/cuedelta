import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { draftNotes, findClashes, toMin } from "@/lib/bible.js";
import { BibleControls, CopyNote } from "./bible-controls";

export const dynamic = "force-dynamic";
export const metadata = { title: "Show bible" };

type Cue = { t: string; title: string; owner: string; was?: string };
type Bible = { v: number; cues: Cue[]; cause: string; at: string };

export default async function BiblePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member) notFound();
  const { data: project } = await supabase.from("projects").select("id, name").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data: row } = await getAdminSupabase().from("app_config").select("value").eq("key", `bible_${id}`).maybeSingle();
  let bible: Bible = { v: 0, cues: [], cause: "", at: "" };
  try { if (row?.value) bible = JSON.parse(row.value) as Bible; } catch { /* empty */ }

  const clashes = findClashes(bible.cues) as { at: number; text: string }[];
  const moved = bible.cues.filter((c) => c.was && c.was !== c.t);
  const cateringMoved = moved.find((c) => c.owner === "Catering");
  const cateringDelta = cateringMoved ? (toMin(cateringMoved.t) ?? 0) - (toMin(cateringMoved.was ?? cateringMoved.t) ?? 0) : 0;
  const drafts = draftNotes(bible.cues, bible.cause) as { to: string; body: string }[];

  return (
    <main className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <div className="max-w-6xl mx-auto px-5 md:px-8 py-10">
        <Link href={`/app/projects/${id}/output`} className="text-xs text-dim hover:text-[var(--text)]">← Output</Link>
        <p className="text-[11px] uppercase tracking-[0.14em] text-faint font-semibold mt-6 mb-2">Living show bible · run of show that checks itself</p>
        <h1 className="font-title text-4xl md:text-5xl tracking-[-0.02em]">One change. Everything checked.</h1>

        <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-5 mt-8 items-start">
          <section className="panel hairline rounded-2xl p-6">
            {bible.v > 1 ? (
              <>
                <p className="text-xs text-faint">Change detected, v{bible.v}</p>
                <h2 className="text-xl mt-1.5 leading-snug">{bible.cause}</h2>
                <h3 className="text-sm font-semibold mt-6">Ripple</h3>
                <dl className="mt-2 text-sm divide-y divide-[var(--line,rgba(0,0,0,0.08))]">
                  <div className="flex justify-between py-2"><dt>{moved.length} cue{moved.length === 1 ? "" : "s"} shifted</dt><dd className="text-dim">auto</dd></div>
                  <div className="flex justify-between py-2"><dt>{clashes.length} clash{clashes.length === 1 ? "" : "es"} found</dt><dd className={clashes.length ? "text-[var(--accent)]" : "text-dim"}>{clashes.length ? "review" : "clear"}</dd></div>
                  {cateringMoved && <div className="flex justify-between py-2"><dt>Catering call time</dt><dd className="text-dim font-num">{cateringDelta > 0 ? "+" : ""}{cateringDelta} min</dd></div>}
                  <div className="flex justify-between py-2"><dt>Budget impact</dt><dd className="text-dim">not estimated, ask Budget</dd></div>
                </dl>
                <h3 className="text-sm font-semibold mt-6">Drafted for you to send</h3>
                {drafts.length ? (
                  <ul className="mt-2 space-y-3">
                    {drafts.map((d) => (<li key={d.to}><p className="text-sm font-medium">Note to {d.to}</p><p className="text-xs text-dim mt-1 leading-relaxed">{d.body}</p><CopyNote text={d.body} /></li>))}
                  </ul>
                ) : <p className="text-xs text-dim mt-2">No cues moved.</p>}
                <p className="text-[11px] text-faint mt-4">Nothing is sent from here. Copy a note and send it yourself.</p>
              </>
            ) : (
              <>
                <h2 className="text-xl leading-snug">Change a time, see what moves.</h2>
                <p className="text-sm text-dim mt-2 leading-relaxed">Move one cue and every later cue shifts with it. The bible flags clashes and drafts a note for each team whose time changed. Nothing is sent for you.</p>
              </>
            )}
            <BibleControls projectId={id} cues={bible.cues} hasCues={bible.cues.length > 0} />
          </section>

          <section className="panel hairline rounded-2xl p-6">
            <div className="flex items-baseline justify-between gap-3 border-b border-[var(--line,rgba(0,0,0,0.08))] pb-2">
              <h2 className="text-lg font-medium">Show day{bible.v ? ` · v${bible.v}` : ""}</h2>
              {bible.v > 1 && <span className="text-[11px] text-faint">v{bible.v - 1} to v{bible.v} diff on</span>}
            </div>
            {bible.cues.length === 0 ? (
              <p className="text-sm text-dim py-8">No cues yet. Build from the run of show, or add the first cue.</p>
            ) : (
              <ol>
                {bible.cues.map((c, i) => (
                  <li key={`${c.t}-${c.title}`}>
                    <div className="flex items-center gap-4 py-3 border-b border-[var(--line,rgba(0,0,0,0.08))]">
                      <span className="font-num text-sm text-faint w-12 shrink-0">{c.t}</span>
                      <span className="text-sm flex-1 min-w-0">{c.title}{c.was && c.was !== c.t && <span className="text-faint"> (was {c.was})</span>}</span>
                      <span className="text-[11px] hairline rounded-full px-2.5 py-0.5 text-dim shrink-0">{c.owner}</span>
                    </div>
                    {clashes.filter((k) => k.at === i).map((k) => (
                      <p key={k.text} className="my-2 rounded-lg bg-[var(--accent-soft)] px-3 py-2 text-sm"><strong>Clash.</strong> {k.text}</p>
                    ))}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
