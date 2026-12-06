"use client";

import { useState } from "react";

const PLAN_LABEL: Record<string, string> = { pilot: "Starter (free)", studio: "Studio", agency: "Agency" };

export function BillingCard({ plan, status, periodEnd, hasCustomer, banner }: { plan: string; status: string | null; periodEnd: string | null; hasCustomer: boolean; banner?: string | null }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function go(path: string, body?: object, tag = path) {
    setBusy(tag); setError(null);
    const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) });
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.url) { window.location.href = j.url; return; }
    setBusy(null); setError(j.error ?? "Something went wrong. Try again.");
  }

  const paid = plan === "studio" || plan === "agency";
  return (
    <div className="mx-card p-6 mb-8">
      {banner === "success" && <p className="text-sm text-[var(--ok)] font-medium mb-3">Payment received. Your plan and credits update in a few seconds.</p>}
      {banner === "changed" && <p className="text-sm text-[var(--ok)] font-medium mb-3">Plan changed. The difference is prorated on your next invoice, and your plan and credits update in a few seconds.</p>}
      {banner === "canceled" && <p className="text-sm mx-dim mb-3">Checkout canceled. Nothing was charged.</p>}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[13px] font-semibold mx-dim">Plan</p>
          <p className="text-2xl font-semibold tracking-[-0.03em]">{PLAN_LABEL[plan] ?? plan}{status && paid && status !== "active" ? <span className="mx-chip ml-3 align-middle">{status.replace("_", " ")}</span> : null}</p>
          {paid && periodEnd && <p className="text-sm mx-dim mt-1" suppressHydrationWarning>Renews {new Date(periodEnd).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!paid && <button onClick={() => go("/api/billing/checkout", { plan: "studio" }, "studio")} disabled={!!busy} className="px-5 min-h-11 rounded-full bg-[var(--mx-acc)] text-white text-sm font-semibold hover:opacity-90 transition disabled:opacity-50">{busy === "studio" ? "Opening..." : "Upgrade to Studio, $49/mo"}</button>}
          {plan !== "agency" && <button onClick={() => go("/api/billing/checkout", { plan: "agency" }, "agency")} disabled={!!busy} className="px-5 min-h-11 rounded-full hairline text-sm font-semibold hover:bg-[var(--mx-card2)] transition disabled:opacity-50">{busy === "agency" ? "Opening..." : "Agency, $149/mo"}</button>}
          {hasCustomer && paid && <button onClick={() => go("/api/billing/portal", {}, "portal")} disabled={!!busy} className="px-5 min-h-11 rounded-full hairline text-sm font-semibold hover:bg-[var(--mx-card2)] transition disabled:opacity-50">{busy === "portal" ? "Opening..." : "Manage billing"}</button>}
        </div>
      </div>
      {error && <p role="alert" className="mx-err mt-3">{error}</p>}
    </div>
  );
}
