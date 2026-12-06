import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { buildBundleFiles, slugify, zipStore } from "@/lib/bundle.js";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers export agents" }, { status: 403 });
  const { data: project } = await supabase.from("projects").select("id, name").eq("id", projectId).maybeSingle();
  if (!project) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const agentId = new URL(req.url).searchParams.get("agent");
  let q = supabase.from("agents").select("id, name, department, instructions").eq("project_id", projectId).order("created_at");
  if (agentId) q = q.eq("id", agentId);
  const { data: agents } = await q;
  if (!agents?.length) return NextResponse.json({ error: "No agents to export" }, { status: 404 });

  const files = buildBundleFiles(agents as { name: string; department: string; instructions: string }[], { teamName: agentId ? null : project.name });
  const zip = zipStore(files);
  const fname = `${slugify(agentId ? agents[0].name : project.name)}-agents.zip`;
  return new Response(zip, { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${fname}"`, "cache-control": "no-store" } });
}
