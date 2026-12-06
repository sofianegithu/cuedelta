import { notFound } from "next/navigation";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { dailyCap, sentToday } from "@/lib/vendor-desk";
import { VendorsView, type VendorRow, type LogRow } from "./vendors-view";

export default async function VendorsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, member } = await getSessionContext();
  if (!member) return null;
  const { data: project } = await supabase.from("projects").select("id, name").eq("id", id).maybeSingle();
  if (!project) notFound();
  const { data: mem } = await supabase.from("memory_items").select("id, type, title, content, updated_at").eq("project_id", id).in("type", ["vendor", "note"]).order("updated_at", { ascending: false });
  const vendors = (mem ?? []).filter((m) => m.type === "vendor") as unknown as VendorRow[];
  const log = (mem ?? []).filter((m) => m.type === "note" && (m.content as { kind?: string } | null)?.kind === "send_log") as unknown as LogRow[];
  const used = await sentToday(getAdminSupabase(), member.agency_id);
  return (
    <div className="p-6 md:p-10 max-w-5xl mx-auto w-full">
      <h1 className="font-title text-4xl mb-1">Vendor desk</h1>
      <p className="text-dim text-sm mb-8">{project.name}. Emails go out only after a manager approves the exact words. Replies are shown as untrusted text.</p>
      <VendorsView projectId={id} vendors={vendors} log={log} isManager={member.role === "manager"} used={used} cap={dailyCap()} />
    </div>
  );
}
