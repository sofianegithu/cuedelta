import Link from "next/link";
import { McpPresets } from "./mcp-presets";
import { Wallet, Users } from "lucide-react";
import { getSessionContext } from "@/lib/supabase/server";
import { CONNECTORS } from "@/lib/connectors";
import { SettingsClient } from "./settings-client";
import { ProviderKeys } from "./provider-keys";
import { isSelfHosted } from "@/lib/deployment";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ connect?: string }>;
}) {
  const { supabase, member } = await getSessionContext();
  if (!member) return null;
  const { connect } = await searchParams;

  const [{ data: integrations }, { data: projects }] = await Promise.all([
    supabase
      .from("integrations")
      .select("id, provider, status, account_label, created_at")
      .eq("agency_id", member.agency_id)
      .order("created_at", { ascending: false }),
    supabase.from("projects").select("id, name").eq("agency_id", member.agency_id).order("created_at", { ascending: false }),
  ]);
  const ids = (integrations ?? []).map((i) => i.id);
  const { data: routes } = ids.length
    ? await supabase.from("integration_routes").select("id, integration_id, project_id, match").in("integration_id", ids)
    : { data: [] };

  return (
    <div className="p-6 md:p-10 max-w-3xl mx-auto w-full">
      <h1 className="font-title text-4xl mb-1">Settings</h1>
      <p className="text-dim text-sm mb-8">Your workspace, plan and the channels your clients already use.</p>
      <section aria-label="Workspace" className="grid gap-4 sm:grid-cols-2 mb-8">
        <Link href="/app/credits" className="panel p-5 flex items-center gap-3 hover:border-[var(--border-strong)] transition">
          <span className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center"><Wallet size={18} /></span>
          <span><span className="block text-sm font-medium">Plan and credits</span><span className="block text-xs text-faint">Balance, ledger and billing</span></span>
        </Link>
        <Link href="/app/team" className="panel p-5 flex items-center gap-3 hover:border-[var(--border-strong)] transition">
          <span className="w-10 h-10 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center"><Users size={18} /></span>
          <span><span className="block text-sm font-medium">Team</span><span className="block text-xs text-faint">Invite people and set roles</span></span>
        </Link>
      </section>
      <h2 className="text-sm font-medium mb-3">Channels</h2>
      {connect === "ok" && <div className="panel p-4 mb-6 text-sm text-[var(--ok)]">Channel connected.</div>}
      {connect === "failed" && <div className="panel p-4 mb-6 text-sm text-[var(--danger)]">The connection did not finish. Try again.</div>}
      <SettingsClient
        connectors={CONNECTORS.map((c) => ({ key: c.key, label: c.label, matchHint: c.matchHint, comingSoon: "comingSoon" in c && c.comingSoon }))}
        integrations={integrations ?? []}
        routes={routes ?? []}
        projects={projects ?? []}
        isManager={member.role === "manager"}
      />
      {isSelfHosted() && (
        <div className="mt-6">
          <ProviderKeys isManager={member.role === "manager"} />
        </div>
      )}
      {isSelfHosted() && (
        <div className="mt-6">
          <McpPresets isManager={member.role === "manager"} />
        </div>
      )}
    </div>
  );
}
