import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { PLANS, type PlanId } from "@/lib/billing/plans";
import { stripe, stripeConfigured } from "@/lib/billing/stripe";

export const runtime = "nodejs";

/** Managers start a subscription Checkout for their agency. */
export async function POST(req: Request) {
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Only managers can change the plan" }, { status: 403 });
  if (!stripeConfigured()) return NextResponse.json({ error: "Billing is not available yet" }, { status: 503 });

  const body = await req.json().catch(() => ({}));
  const plan = String(body.plan ?? "") as PlanId;
  if (!(plan in PLANS)) return NextResponse.json({ error: "Unknown plan" }, { status: 400 });

  const admin = getAdminSupabase();
  const { data: agency } = await admin.from("agencies").select("id, name, stripe_customer_id, stripe_subscription_id, plan, plan_status").eq("id", member.agency_id).single();
  if (!agency) return NextResponse.json({ error: "Agency not found" }, { status: 404 });

  const prices = await stripe<{ data: { id: string }[] }>("GET", "/prices", { "lookup_keys[]": PLANS[plan].lookupKey, active: true });
  const priceId = prices.data[0]?.id;
  if (!priceId) return NextResponse.json({ error: "Plan price is not set up" }, { status: 503 });

  let customer = agency.stripe_customer_id as string | null;
  if (!customer) {
    const c = await stripe<{ id: string }>("POST", "/customers", { email: member.email || user.email, name: agency.name, metadata: { agency_id: agency.id } });
    customer = c.id;
    await admin.from("agencies").update({ stripe_customer_id: customer }).eq("id", agency.id);
  }

  // Already subscribed: change the existing subscription instead of opening a second one (two would both bill).
  const subId = agency.stripe_subscription_id as string | null;
  if (subId && ["active", "trialing", "past_due"].includes(String(agency.plan_status ?? ""))) {
    if (agency.plan === plan) return NextResponse.json({ error: `You are already on the ${PLANS[plan].name} plan.` }, { status: 400 });
    try {
      const sub = await stripe<{ status: string; items: { data: { id: string }[] } }>("GET", `/subscriptions/${subId}`);
      const itemId = sub.items?.data?.[0]?.id;
      if (["active", "trialing", "past_due"].includes(sub.status) && itemId) {
        await stripe("POST", `/subscriptions/${subId}`, {
          items: [{ id: itemId, price: priceId }],
          proration_behavior: "create_prorations",
          metadata: { agency_id: agency.id, plan },
        });
        // The webhook sets the plan and grants credits; send the user back with a clear notice.
        return NextResponse.json({ url: `${new URL(req.url).origin}/app/credits?billing=changed`, changed: true });
      }
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Could not change the plan" }, { status: 502 });
    }
  }

  const origin = new URL(req.url).origin;
  const session = await stripe<{ url: string }>("POST", "/checkout/sessions", {
    mode: "subscription",
    customer,
    client_reference_id: agency.id,
    line_items: [{ price: priceId, quantity: 1 }],
    success_url: `${origin}/app/credits?billing=success`,
    cancel_url: `${origin}/app/credits?billing=canceled`,
    subscription_data: { metadata: { agency_id: agency.id, plan } },
    metadata: { agency_id: agency.id, plan },
    allow_promotion_codes: true,
  });
  return NextResponse.json({ url: session.url });
}
