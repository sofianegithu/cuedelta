import { isSelfHosted } from "@/lib/deployment";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { NO_KEY, getProvider, validateBaseUrl, testProviderKey } from "@/lib/llm/providers";

export const runtime = "nodejs";

/**
 * Test-connection button. Two modes:
 * - {provider} only: tests the stored key for this agency.
 * - {provider, api_key, base_url}: tests unsaved form values before saving.
 * Managers only.
 */
export async function POST(req: Request) {
  if (!isSelfHosted()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers manage provider keys" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const providerId = String(body.provider ?? "");
  const spec = getProvider(providerId);
  if (!spec) return NextResponse.json({ error: "Unknown provider" }, { status: 400 });

  let apiKey = String(body.api_key ?? "").trim() || (spec.keyOptional && body.base_url ? NO_KEY : "");
  let baseUrl = String(body.base_url ?? "").trim();

  const admin = getAdminSupabase();
  if (!apiKey) {
    const { data } = await admin
      .from("provider_keys")
      .select("api_key, base_url")
      .eq("agency_id", member.agency_id)
      .eq("provider", providerId)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "No key saved for this provider" }, { status: 404 });
    apiKey = data.api_key;
    baseUrl = baseUrl || data.base_url;
  }
  const bu = validateBaseUrl(baseUrl || spec.defaultBaseUrl, { allowPrivateHttp: !!spec.keyOptional });
  if (!bu.ok) return NextResponse.json({ error: bu.error }, { status: 400 });

  const result = await testProviderKey(providerId, apiKey, bu.value);

  // Persist the outcome when a stored key exists.
  await admin
    .from("provider_keys")
    .update({
      status: result.ok ? "ok" : "failed",
      last_tested_at: new Date().toISOString(),
      last_error: result.ok ? null : result.detail,
      updated_at: new Date().toISOString(),
    })
    .eq("agency_id", member.agency_id)
    .eq("provider", providerId);

  return NextResponse.json(result);
}
