"use client";

import { Suspense, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthFrame, Field } from "@/components/landing/auth-card";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { Turnstile, TURNSTILE_SITE_KEY } from "@/components/auth/turnstile";
import { GoogleButton, OrDivider } from "@/components/auth/google-button";

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const inviteToken = params.get("invite");
  const [agency, setAgency] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [sent, setSent] = useState(false);
  const [resendMsg, setResendMsg] = useState<string | null>(null);
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const onToken = useCallback((t: string | null) => setCaptcha(t), []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (TURNSTILE_SITE_KEY && !captcha) {
      setError("Please complete the check below.");
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = getBrowserSupabase();
    const { data: su, error: signUpError } = await supabase.auth.signUp({
      email, password,
      options: {
        ...(captcha ? { captchaToken: captcha } : {}),
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        // Kept on the account so the workspace is created after the email is confirmed.
        data: { agency_name: agency, display_name: name, ...(inviteToken ? { invite_token: inviteToken } : {}) },
      },
    });
    if (signUpError) {
      setBusy(false);
      // Same wording for every failure except password rules, so the form never reveals which emails have accounts.
      setError(/password/i.test(signUpError.message) ? signUpError.message : "We could not create your account. Check your details and try again, or log in if you already have one.");
      setShowLogin(true);
      return;
    }
    if (!su.session) {
      // Email confirmation is on: no session until the link is opened.
      setBusy(false);
      setSent(true);
      return;
    }
    const res = await fetch("/api/auth/create-agency", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ agencyName: agency, displayName: name, inviteToken }),
    });
    setBusy(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error ?? "Could not create the workspace. Try logging in instead.");
      if (j.code === "signin") setShowLogin(true);
      return;
    }
    router.replace("/app");
    router.refresh();
  }

  async function resend() {
    setResendMsg(null);
    const { error: rErr } = await getBrowserSupabase().auth.resend({ type: "signup", email, options: { emailRedirectTo: `${window.location.origin}/auth/callback` } });
    setResendMsg(rErr ? "Could not resend just now. Wait a minute and try again." : "Sent again. It can take a minute to arrive.");
  }

  if (sent) {
    return (
      <AuthFrame buddy="show" title="Check your inbox" sub={`We sent a confirmation link to ${email}. Open it to finish setting up your workspace.`}>
        <div className="space-y-4 text-sm mx-dim">
          <p>Nothing there after a minute? Look in spam, or send it again.</p>
          <button type="button" onClick={resend} className="mx-btn">Resend the email</button>
          {resendMsg && <p role="status" className="text-xs">{resendMsg}</p>}
          <p className="text-center">Wrong address? <button type="button" onClick={() => setSent(false)} className="mx-acc font-medium">Go back</button></p>
        </div>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame buddy="show" title={inviteToken ? "Join your agency" : "Create your agency"} sub={inviteToken ? "Accept the invite and join the workspace." : "One minute to your first digital crew."}>
      {!inviteToken && (
        <>
          <GoogleButton />
          <OrDivider />
        </>
      )}
      <form onSubmit={onSubmit} className="space-y-4">
        {!inviteToken && <Field id="agency" label="Agency name" required value={agency} onChange={(e) => setAgency(e.target.value)} placeholder="e.g. Lighthouse Events" />}
        <Field id="name" label="Your name" required value={name} onChange={(e) => setName(e.target.value)} />
        <Field id="email" label="Work email" type="email" required autoComplete="email" value={email}
          onChange={(e) => { setEmail(e.target.value); if (emailHint) setEmailHint(null); }}
          onBlur={() => { if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim())) setEmailHint("That email address does not look complete."); }} />
        {emailHint && <p className="text-xs mx-acc -mt-2">{emailHint}</p>}
        <Field id="password" label="Password" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Turnstile onToken={onToken} />
        {error && <p role="alert" className="mx-err">{error}{showLogin && <> <Link href="/login" className="underline font-medium">Log in</Link></>}</p>}
        <button type="submit" disabled={busy} className="mx-btn">{busy ? "Setting up..." : inviteToken ? "Join workspace" : "Create workspace"}</button>
      </form>
      <p className="mt-6 text-sm mx-dim text-center">
        Already have an account? <Link href="/login" className="mx-acc font-medium">Log in</Link>
      </p>
    </AuthFrame>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      <SignupForm />
    </Suspense>
  );
}
