import { NextResponse } from "next/server";
import { hasDrainSecret } from "@/lib/safe-compare";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { capacitySnapshot } from "@/lib/capacity";

export const runtime = "nodejs";

/**
 * Capacity and spend snapshot for monitoring and budget alerts.
 * Protected by DRAIN_SECRET (header x-drain-secret). Budgets via env DAILY_BUDGET_USD / MONTHLY_BUDGET_USD.
 */
export async function GET(req: Request) {
  if (!hasDrainSecret(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  return NextResponse.json(await capacitySnapshot(getAdminSupabase()));
}
