import { NextResponse } from "next/server";
import { hasDrainSecret } from "@/lib/safe-compare";
import { drainJobs } from "@/lib/jobs/drain";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Manual/cron drain. Protected by the shared drain secret. */
export async function POST(req: Request) {
  if (!hasDrainSecret(req)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const n = await drainJobs(20);
  return NextResponse.json({ ok: true, processed: n });
}
