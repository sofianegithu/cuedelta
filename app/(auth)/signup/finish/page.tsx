"use client";

import { useEffect, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { AuthFrame, Field } from "@/components/landing/auth-card";

export const dynamic = "force-dynamic";

/** Landing page for first-time Google sign-ins: the account exists, the workspace does not. */
export default function FinishSignupPage() {
  const router = useRouter();
  const [agency, setAgency] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // After email confirmation the details typed at signup are on the account: create the workspace straight away.
  useEffect(() => {
    void getBrowserSupabase().auth.getUser().then(({ data }) => {
      const m = (data.user?.user_metadata ?? {}) as { agency_name?: string; display_name?: string; invite_token?: string };
      if (m.display_name) setName(m.display_name);
      if (m.agency_name) setAgency(m.agency_name);
      if (m.invite_token || (m.agency_name && m.display_name)) void create(m.agency_name ?? "", m.display_name ?? "", m.invite_token);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function create(agencyName: string, displayName: string, inviteToken?: string) {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/create-agency", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agencyName, displayName, inviteToken }),
    });
    setBusy(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Could not create the workspace. Please try again.");
      return;
    }
    router.replace("/app");
    router.refresh();
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/auth/create-agency", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agencyName: agency, displayName: name }),
    });
    setBusy(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Could not create the workspace. Please try again.");
      return;
    }
    router.replace("/app");
    router.refresh();
  }

  return (
    <AuthFrame buddy="show" title="One last step" sub="Name your agency and your workspace is ready.">
      <form onSubmit={onSubmit} className="space-y-4">
        <Field id="agency" label="Agency name" required value={agency} onChange={(e) => setAgency(e.target.value)} placeholder="e.g. Lighthouse Events" />
        <Field id="name" label="Your name" required value={name} onChange={(e) => setName(e.target.value)} />
        {error && <p role="alert" className="mx-err">{error}</p>}
        <button type="submit" disabled={busy} className="mx-btn">{busy ? "Setting up..." : "Create workspace"}</button>
      </form>
    </AuthFrame>
  );
}
