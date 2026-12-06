import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Same-site paths only: reject protocol-relative ("//host") and backslash tricks ("/\\host"). */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\") || /[\u0000-\u001f]/.test(next)) return "/app";
  return next;
}

/** OAuth return point: swap the code for a session (cookies set server-side), then send the user to the right place. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const origin = url.origin;

  if (!code) return NextResponse.redirect(new URL("/login", origin));

  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error.message)}`, origin));

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", origin));

  // First Google sign-in: no workspace yet -> finish setup (agency name). Existing member -> straight in.
  const admin = getAdminSupabase();
  const { data: member } = await admin.from("members").select("id").eq("user_id", user.id).maybeSingle();
  if (!member) return NextResponse.redirect(new URL("/signup/finish", origin));

  return NextResponse.redirect(new URL(safeNext(next), origin));
}
