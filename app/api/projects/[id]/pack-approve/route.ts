import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { makeShareToken } from "@/lib/share";
import { expandBudgetItems } from "@/lib/export/budget.js";

export const runtime = "nodejs";

/** Mark the current proposal pack version approved and hand back the client links. Managers only. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Only managers can approve the pack" }, { status: 403 });
  const { data: project } = await supabase.from("projects").select("id").eq("id", id).eq("agency_id", member.agency_id).maybeSingle();
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = (await req.json().catch(() => ({}))) as { version?: number };
  const version = Number(body.version ?? 0) || 0;
  if (!version) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const admin = getAdminSupabase();
  // Never send an empty pack: the pack needs a budget, a run of show and vendors.
  const { data: mem } = await admin.from("memory_items").select("type, title, content, updated_at").eq("project_id", id).in("type", ["budget_line", "timeline", "vendor"]).limit(200);
  const has = (t: string) => (mem ?? []).some((m) => m.type === t);
  const missing = [
    !expandBudgetItems((mem ?? []).filter((m) => m.type === "budget_line")).length && "a budget",
    !has("timeline") && "a run of show",
    !has("vendor") && "vendors",
  ].filter(Boolean) as string[];
  if (missing.length) return NextResponse.json({ error: `The pack is not ready: it still needs ${missing.join(", ")}.` }, { status: 409 });
  const { error } = await admin.from("app_config").upsert({ key: `pack_approved_${id}`, value: `${version}:${new Date().toISOString()}` });
  if (error) return NextResponse.json({ error: "Could not approve. Try again." }, { status: 500 });

  await admin.from("app_config").upsert({ key: `share_made_${id}`, value: new Date().toISOString() });
  const { data: row } = await admin.from("app_config").select("value").eq("key", `share_epoch_${id}`).maybeSingle();
  const token = makeShareToken(id, Number(row?.value ?? 0) || 0);
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
  return NextResponse.json({ ok: true, shareUrl: token ? `${base}/share/${token}` : null });
}
