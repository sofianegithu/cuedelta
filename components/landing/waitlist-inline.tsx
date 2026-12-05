"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";

/** Inline email-only waitlist capture for the landing page. */
export function WaitlistInline() {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || state === "sending") return;
    setState("sending");
    setError("");
    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (res.ok) {
        setState("done");
      } else {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setError(j.error ?? "Something went wrong. Try again.");
        setState("error");
      }
    } catch {
      setError("Something went wrong. Try again.");
      setState("error");
    }
  }

  if (state === "done") {
    return (
      <div className="shrink-0">
        <p className="font-semibold text-lg tracking-[-0.02em]">You are on the list.</p>
        <p className="text-sm mx-dim mt-1">We will write to {email} when your invite is ready.</p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="w-full md:w-auto shrink-0">
      <div className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@agency.com"
          aria-label="Email for the waitlist"
          className="mx-input sm:w-64"
        />
        <button
          type="submit"
          disabled={state === "sending"}
          className="group inline-flex items-center justify-center gap-2 rounded-full px-6 h-11 font-medium text-white whitespace-nowrap"
          style={{ background: "var(--mx-grad)" }}
        >
          {state === "sending" ? "Joining..." : "Join the waitlist"}
          <ArrowRight size={15} className="transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
      {state === "error" && <p className="mx-err mt-2 text-[13px]">{error}</p>}
    </form>
  );
}
