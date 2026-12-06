import Link from "next/link";
import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/supabase/server";
import { AgentBuilderForm } from "./builder-form";

export default async function AgentBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member || member.role !== "manager") notFound();
  const { data: project } = await supabase.from("projects").select("id, name").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data: agency } = await supabase.from("agencies").select("plan").eq("id", member.agency_id).single();
  const plan = (agency?.plan as string | undefined) ?? "pilot";

  return (
    <div className="p-6 md:p-10 max-w-2xl mx-auto w-full">
      <h1 className="font-title text-4xl mb-1">New agent</h1>
      {plan === "pilot" ? (
        <div className="panel p-6 mt-6 space-y-3">
          <p className="text-sm">Custom agents are part of the <span className="font-medium">Studio</span> plan. Your starter crew of five covers every department out of the box.</p>
          <p className="text-sm text-dim">Studio also brings 5 active projects, 5,000 credits a month and 3 seats.</p>
          <Link href="/app/credits" className="inline-block px-5 py-2.5 rounded-xl bg-[var(--accent)] text-white text-sm font-medium">See plans</Link>
        </div>
      ) : (
        <>
          <p className="text-dim text-sm mb-8">For {project.name}. Give it a department and clear instructions; the model is picked automatically.</p>
          <AgentBuilderForm projectId={id} />
          <p className="text-sm text-dim mt-8">Coming from another tool? <Link href={`/app/projects/${id}/agents/import`} className="underline">Import agents from a folder</Link>.</p>
        </>
      )}
    </div>
  );
}
