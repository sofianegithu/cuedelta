import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";

/** Managers set or clear the credit cap for one project. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers set the credit cap" }, { status: 403 });
  const body = await req.json().catch(() => ({}));
  const raw = body.creditCap;
  let cap: number | null = null;
  if (raw !== null && raw !== undefined && raw !== "") {
    cap = Number(raw);
    if (!Number.isFinite(cap) || cap <= 0) return NextResponse.json({ error: "The credit cap must be more than 0. Leave it empty for no cap." }, { status: 400 });
    cap = Math.round(cap * 100) / 100;
  }
  const admin = getAdminSupabase();
  const { data: project } = await admin.from("projects").select("id, agency_id").eq("id", id).maybeSingle();
  if (!project || project.agency_id !== member.agency_id) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { error } = await admin.from("projects").update({ credit_cap: cap }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Close the open "cap reached" cards: the cap changed, agents can run again if there is room.
  await admin.from("cards").update({ status: "resolved" }).eq("project_id", id).eq("title", "Project credit cap reached").eq("status", "open");
  return NextResponse.json({ ok: true, creditCap: cap });
}
