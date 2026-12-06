import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { stripe, stripeConfigured } from "@/lib/billing/stripe";

export const runtime = "nodejs";

/** Managers open the Stripe customer portal to change card, plan or cancel. */
export async function POST(req: Request) {
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Only managers can manage billing" }, { status: 403 });
  if (!stripeConfigured()) return NextResponse.json({ error: "Billing is not available yet" }, { status: 503 });
  const admin = getAdminSupabase();
  const { data: agency } = await admin.from("agencies").select("stripe_customer_id").eq("id", member.agency_id).single();
  if (!agency?.stripe_customer_id) return NextResponse.json({ error: "No subscription yet" }, { status: 400 });
  const session = await stripe<{ url: string }>("POST", "/billing_portal/sessions", {
    customer: agency.stripe_customer_id,
    // Optional Cuedelta-branded portal configuration. Without it Stripe uses the account default.
    ...(process.env.STRIPE_PORTAL_CONFIG ? { configuration: process.env.STRIPE_PORTAL_CONFIG } : {}),
    return_url: `${new URL(req.url).origin}/app/credits`,
  });
  return NextResponse.json({ url: session.url });
}
