import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** Mark or unmark a memory item as a client deliverable. The flag lives inside the item's content JSON (no schema change). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Only managers mark deliverables" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const itemId = String(body.itemId ?? "");
  const deliverable = body.deliverable !== false;
  if (!itemId) return NextResponse.json({ error: "Bad request" }, { status: 400 });

  const { data: item } = await supabase
    .from("memory_items")
    .select("id, content")
    .eq("id", itemId)
    .eq("project_id", projectId)
    .eq("agency_id", member.agency_id)
    .maybeSingle();
  if (!item) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const content = { ...((item.content ?? {}) as Record<string, unknown>) };
  if (deliverable) content.deliverable = true;
  else delete content.deliverable;
  const { error } = await supabase.from("memory_items").update({ content, updated_by_member: member.id }).eq("id", itemId);
  if (error) return NextResponse.json({ error: "Could not update that. Try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
