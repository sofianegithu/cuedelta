import { NextResponse } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { PLANS, planFromLookupKey, type PlanId } from "@/lib/billing/plans";
import { verifyWebhook } from "@/lib/billing/stripe";

export const runtime = "nodejs";

interface StripeEvent { id: string; type: string; data: { object: Record<string, any> } } // eslint-disable-line @typescript-eslint/no-explicit-any

/** Stripe webhook: activates the plan and grants credits. Signature verified, idempotent per event id. */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const payload = await req.text();
  if (!(await verifyWebhook(payload, req.headers.get("stripe-signature"), secret))) {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }
  const event = JSON.parse(payload) as StripeEvent;
  const admin = getAdminSupabase();

  // Idempotency: skip events already processed. The id is recorded only after the work succeeds,
  // so a failure returns 500 and Stripe retries instead of the event being lost.
  const { data: seen } = await admin.from("stripe_events").select("id").eq("id", event.id).maybeSingle();
  if (seen) return NextResponse.json({ ok: true, duplicate: true });
  const ok = async <T extends { error: { message: string } | null }>(p: PromiseLike<T>): Promise<T> => {
    const r = await p;
    if (r.error) throw new Error(r.error.message);
    return r;
  };

  const obj = event.data.object;
  const agencyByCustomer = async (customer: string) =>
    (await admin.from("agencies").select("id").eq("stripe_customer_id", customer).maybeSingle()).data?.id as string | undefined;

  try {
  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const agencyId = (obj.metadata?.agency_id as string | undefined) ?? (await agencyByCustomer(obj.customer));
      if (!agencyId) break;
      const plan = planFromLookupKey(obj.items?.data?.[0]?.price?.lookup_key) ?? (obj.metadata?.plan as PlanId | undefined) ?? null;
      const active = ["active", "trialing", "past_due"].includes(obj.status);
      await ok(admin.from("agencies").update({
        stripe_customer_id: obj.customer,
        stripe_subscription_id: obj.id,
        plan_status: obj.status,
        plan: active && plan ? plan : "pilot",
        plan_period_end: obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString() : (obj.items?.data?.[0]?.current_period_end ? new Date(obj.items.data[0].current_period_end * 1000).toISOString() : null),
      }).eq("id", agencyId));
      break;
    }
    case "customer.subscription.deleted": {
      const agencyId = (obj.metadata?.agency_id as string | undefined) ?? (await agencyByCustomer(obj.customer));
      if (!agencyId) break;
      await ok(admin.from("agencies").update({ plan: "pilot", plan_status: "canceled", stripe_subscription_id: null }).eq("id", agencyId));
      break;
    }
    case "invoice.paid": {
      // Grant the monthly credits on first payment and every renewal.
      const agencyId = await agencyByCustomer(obj.customer);
      if (!agencyId) break;
      const line = obj.lines?.data?.[0];
      const plan = planFromLookupKey(line?.price?.lookup_key ?? line?.pricing?.price_details?.lookup_key) ?? (line?.metadata?.plan as PlanId | undefined) ?? (obj.subscription_details?.metadata?.plan as PlanId | undefined);
      if (!plan || !(plan in PLANS)) break;
      // Plan first, credits second: a retry after a failed grant re-runs the idempotent update, never a double grant.
      await ok(admin.from("agencies").update({ plan, plan_status: "active" }).eq("id", agencyId));
      await ok(admin.rpc("grant_credits", { p_agency: agencyId, p_amount: PLANS[plan].credits, p_kind: "purchase", p_note: `${PLANS[plan].name} plan credits (invoice ${obj.number ?? obj.id})` }));
      break;
    }
    case "invoice.payment_failed": {
      const agencyId = await agencyByCustomer(obj.customer);
      if (agencyId) await ok(admin.from("agencies").update({ plan_status: "past_due" }).eq("id", agencyId));
      break;
    }
  }
  } catch (e) {
    console.error("stripe webhook failed", event.type, e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
  await admin.from("stripe_events").upsert({ id: event.id, type: event.type }, { onConflict: "id", ignoreDuplicates: true });
  return NextResponse.json({ ok: true });
}
