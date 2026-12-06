import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/supabase/server";
import { ImportClient } from "./import-client";

export const metadata = { title: "Import agents" };

export default async function ImportAgentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member || member.role !== "manager") notFound();
  const { data: project } = await supabase.from("projects").select("id, name").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data: agency } = await supabase.from("agencies").select("plan").eq("id", member.agency_id).single();
  const pilot = ((agency?.plan as string | undefined) ?? "pilot") === "pilot";

  return (
    <div className="p-6 md:p-10 max-w-3xl mx-auto w-full">
      <Link href={`/app/projects/${id}`} className="text-xs text-dim hover:text-[var(--text)]">← {project.name}</Link>
      <h1 className="font-title text-4xl mt-4 mb-1">Import agents</h1>
      <p className="text-dim text-sm mb-8 max-w-xl leading-relaxed">Bring agents and skills from Hermes, OpenClaw, Claude Code, Codex CLI or Cursor. Choose a folder. You see a plan first, and nothing is created until you approve it.</p>
      {pilot ? (
        <div className="panel p-6 space-y-3">
          <p className="text-sm">Importing agents is part of the <span className="font-medium">Studio</span> plan, like custom agents.</p>
          <Link href="/app/credits" className="inline-block px-5 py-2.5 rounded-xl bg-[var(--accent)] text-white text-sm font-medium">See plans</Link>
        </div>
      ) : <ImportClient projectId={id} />}
    </div>
  );
}
