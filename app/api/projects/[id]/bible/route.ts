import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { cuesFromTimeline, ownerOf, shiftCues, toMin, fmt } from "@/lib/bible.js";

export const runtime = "nodejs";

type Cue = { t: string; title: string; owner: string; was?: string };
type Bible = { v: number; cues: Cue[]; cause: string; at: string };

/** Show Bible state lives in app_config (no new tables). Managers and producers edit; no model calls. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const { data: project } = await supabase.from("projects").select("id").eq("id", id).eq("agency_id", member.agency_id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { action?: string; time?: string; title?: string; index?: number; mode?: string; cause?: string };
  const admin = getAdminSupabase();
  const key = `bible_${id}`;
  const { data: row } = await admin.from("app_config").select("value").eq("key", key).maybeSingle();
  let cur: Bible = { v: 0, cues: [], cause: "", at: "" };
  try { if (row?.value) cur = JSON.parse(row.value) as Bible; } catch { /* start fresh */ }
  const save = async (b: Bible) => {
    const { error } = await admin.from("app_config").upsert({ key, value: JSON.stringify(b) });
    return error ? NextResponse.json({ error: "Could not save" }, { status: 500 }) : NextResponse.json({ ok: true, bible: b });
  };
  const now = new Date().toISOString();

  if (body.action === "seed") {
    const { data: items } = await supabase.from("memory_items").select("type, title, content").eq("project_id", id).eq("type", "timeline");
    const cues = cuesFromTimeline((items ?? []) as { type: string; title: string; content: unknown }[]) as Cue[];
    if (!cues.length) return NextResponse.json({ error: "No timed cues found in the run of show yet. Add cues by hand." }, { status: 400 });
    return save({ v: 1, cues, cause: "Built from the run of show", at: now });
  }
  if (body.action === "add") {
    const t = fmt(toMin(String(body.time ?? "")) ?? -1);
    if (toMin(String(body.time ?? "")) == null) return NextResponse.json({ error: "Time must look like 18:30" }, { status: 400 });
    const title = String(body.title ?? "").trim().slice(0, 90);
    if (!title) return NextResponse.json({ error: "Add a cue name" }, { status: 400 });
    const cues = [...cur.cues, { t, title, owner: ownerOf(title) }].sort((a, b) => (toMin(a.t) ?? 0) - (toMin(b.t) ?? 0));
    return save({ v: Math.max(1, cur.v), cues, cause: cur.cause || "Cue added", at: now });
  }
  if (body.action === "shift") {
    const res = shiftCues(cur.cues, Number(body.index), String(body.time ?? ""), body.mode === "single" ? "single" : "following") as { cues: Cue[] } | null;
    if (!res) return NextResponse.json({ error: "Pick a cue and a new time that differs from the current one." }, { status: 400 });
    const cause = String(body.cause ?? "").trim().slice(0, 120) || `${cur.cues[Number(body.index)].title} moved`;
    // Earlier "was" markers are kept until the next version, then cleared for cues that did not move this time.
    const prev = new Map(cur.cues.map((c) => [`${c.title}`, c.t]));
    const cues = res.cues.map((c) => ({ ...c, was: prev.get(c.title) !== c.t ? prev.get(c.title) : undefined }));
    return save({ v: cur.v + 1, cues, cause, at: now });
  }
  if (body.action === "reset") return save({ v: 0, cues: [], cause: "", at: now });
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}
