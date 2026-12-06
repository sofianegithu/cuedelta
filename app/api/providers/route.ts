import { isSelfHosted } from "@/lib/deployment";
import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { PROVIDERS, NO_KEY, getProvider, validateBaseUrl, maskKey } from "@/lib/llm/providers";

export const runtime = "nodejs";

/** List configured provider keys, masked. Managers only: keys are credentials. */
export async function GET() {
  if (!isSelfHosted()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers manage provider keys" }, { status: 403 });
  const admin = getAdminSupabase();
  const { data } = await admin
    .from("provider_keys")
    .select("provider, api_key, base_url, status, last_tested_at, last_error, updated_at")
    .eq("agency_id", member.agency_id);
  const configured = (data ?? []).map((k) => ({
    provider: k.provider,
    masked: maskKey(k.api_key),
    base_url: k.base_url,
    status: k.status,
    last_tested_at: k.last_tested_at,
    last_error: k.last_error,
    updated_at: k.updated_at,
  }));
  return NextResponse.json({
    providers: PROVIDERS,
    configured,
  });
}

/** Add or replace a provider key. Managers only. */
export async function POST(req: Request) {
  if (!isSelfHosted()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers manage provider keys" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const providerId = String(body.provider ?? "");
  const spec = getProvider(providerId);
  if (!spec) return NextResponse.json({ error: "Unknown provider" }, { status: 400 });
  const apiKey = String(body.api_key ?? "").trim() || (spec.keyOptional ? NO_KEY : "");
  if (apiKey.length < 8) return NextResponse.json({ error: "Key looks too short" }, { status: 400 });
  const bu = validateBaseUrl(String(body.base_url || spec.defaultBaseUrl), { allowPrivateHttp: !!spec.keyOptional });
  if (!bu.ok) return NextResponse.json({ error: bu.error }, { status: 400 });

  const admin = getAdminSupabase();
  const { error } = await admin.from("provider_keys").upsert(
    {
      agency_id: member.agency_id,
      provider: providerId,
      api_key: apiKey,
      base_url: bu.value,
      status: "untested",
      last_error: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "agency_id,provider" }
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, masked: maskKey(apiKey) });
}

/** Remove a provider key. Managers only. */
export async function DELETE(req: Request) {
  if (!isSelfHosted()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (member.role !== "manager") return NextResponse.json({ error: "Managers manage provider keys" }, { status: 403 });
  const providerId = new URL(req.url).searchParams.get("provider") ?? "";
  if (!getProvider(providerId)) return NextResponse.json({ error: "Unknown provider" }, { status: 400 });
  const admin = getAdminSupabase();
  await admin.from("provider_keys").delete().eq("agency_id", member.agency_id).eq("provider", providerId);
  return NextResponse.json({ ok: true });
}
