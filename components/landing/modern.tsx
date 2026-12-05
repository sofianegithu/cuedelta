"use client";

import Link from "next/link";
import { AnimatePresence, m } from "framer-motion";
import { ArrowRight, Plus, Star } from "lucide-react";
import { Buddy } from "@/components/landing/buddy";
import { ProductWindow, StageHero, StudioHero } from "@/components/landing/heroes";
import { Status, TEAM, useCycle } from "@/components/landing/team";
import { GithubLink, GithubMark } from "@/components/landing/github";
import { Logo } from "@/components/landing/logo";
import { MotionRoot, Reveal } from "@/components/landing/motion";
import { ThemeToggle } from "@/components/theme-toggle";
import { WaitlistInline } from "@/components/landing/waitlist-inline";
import { REPO_URL } from "@/lib/brand";

export type Look = "stage" | "studio";

const ease = [0.22, 1, 0.36, 1] as const;
const label = "text-[13px] font-medium tracking-wide";

const features: [string, string][] = [
  ["Today inbox", "One queue of everything that needs you, across every project."],
  ["Production board", "Briefs, quotes, cues and approvals as they move: queued, working, needs you, done."],
  ["Shared memory", "Brief, venue notes, vendor terms and client feedback, cited by every agent."],
  ["Decision cards", "Vendor options with costs and a recommendation. Approve, change or ask why."],
  ["Credit metering", "Every run is metered. You see what the crew costs, to the credit."],
  ["Client-ready exports", "Recap PDF and budget XLSX, built from the event's real state."],
];
const plans = [
  { n: "Starter", p: "Free", sub: "forever, for your first event", li: ["1 project", "A starter crew of up to 5 agents", "200 starting credits", "1 seat", "Today inbox & work board", "Shared memory"], cta: "Start free", href: "/signup" },
  { n: "Studio", p: "$49", per: "/mo", sub: "per agency, billed monthly", li: ["5 active projects", "5,000 credits / month", "3 seats included", "Custom agents", "Multiple managers & roles", "Recap PDF & budget XLSX exports", "Email support"], cta: "Start with Studio", href: "/signup", hot: true },
  { n: "Agency", p: "$149", per: "/mo", sub: "per agency, billed monthly", li: ["Unlimited projects", "20,000 credits / month", "10 seats included", "Everything in Studio"], cta: "Talk to us", href: "mailto:help@eventech.cloud?subject=Agency%20plan" },
];

function Nav() {
  return (
    <div className="sticky top-0 z-40 px-3 md:px-6 pt-3">
      <header className="mx-card !shadow-none !rounded-full max-w-7xl mx-auto h-14 pl-5 pr-2 flex items-center justify-between backdrop-blur-xl">
        <Link href="/" aria-label="Home"><Logo /></Link>
        <nav className="flex items-center gap-1 text-sm">
          {[["#team", "Agents"], ["#features", "Features"], ["#pricing", "Pricing"]].map(([h, t]) => <a key={h} href={h} className="hidden md:inline px-3 py-2 mx-dim hover:text-[var(--mx-fg)] transition">{t}</a>)}
          <GithubLink label="GitHub" className="hidden sm:inline-flex px-3 py-2 mx-dim hover:text-[var(--mx-fg)] transition" />
          <Link href="/login" className="px-3 py-2 mx-dim hover:text-[var(--mx-fg)] transition whitespace-nowrap">Log in</Link>
          <span className="mx-1 [&>button]:size-11 [&>button]:grid [&>button]:place-items-center [&>button]:rounded-full"><ThemeToggle /></span>
          <Link href="/signup" className="whitespace-nowrap rounded-full bg-[var(--mx-fg)] text-[var(--mx-bg)] px-4 py-2.5 font-medium hover:opacity-85 transition">Start free</Link>
        </nav>
      </header>
    </div>
  );
}

function Console({ look }: { look: Look }) {
  const { ref, step, st } = useCycle(7);
  return (
    <div ref={ref} className="mx-card overflow-hidden text-left">
      <div className="flex items-center justify-between px-5 h-12 border-b mx-ln">
        <div className="flex items-center gap-2"><span className="size-2.5 rounded-full bg-[var(--mx-line)]" /><span className="size-2.5 rounded-full bg-[var(--mx-line)]" /><span className="size-2.5 rounded-full bg-[var(--mx-line)]" /><span className="ml-3 text-sm font-medium">Lumen Gala 2026</span></div>
        <span className={`${label} ${step >= 7 ? "mx-acc" : "mx-dim"}`}>{step >= 7 ? "3 need you" : "Crew working"}</span>
      </div>
      <ul className="p-2 md:p-3">
        {TEAM.map((a, i) => {
          const s = st(i);
          return (
            <li key={a.name} className="grid grid-cols-[60px_1fr_auto] lg:grid-cols-[60px_170px_1fr_90px] items-center gap-3 px-2 md:px-3 py-3 rounded-2xl hover:bg-[var(--mx-card2)] transition-colors">
              <Buddy kind={a.kind} state={s} size={62} />
              <div className="min-w-0"><p className="text-[15px] font-medium truncate">{a.name}</p><p className="text-[13px] mx-dim truncate lg:hidden">{s === "working" ? a.task : a.role}</p></div>
              <div className="hidden lg:block">
                <p className="text-[13px] mx-dim truncate mb-1.5">{s === "working" ? a.task : s === "done" ? "Done, report filed" : "Waiting its turn"}</p>
                <span className="block h-1 rounded-full bg-[var(--mx-card2)] overflow-hidden"><m.span className="block h-full rounded-full" style={{ background: "var(--mx-grad)" }} animate={{ width: s === "done" ? "100%" : s === "working" ? "68%" : "0%" }} transition={{ duration: s === "working" ? 1.3 : 0.4, ease: "easeOut" }} /></span>
              </div>
              <div className="justify-self-end"><Status s={s} /></div>
            </li>
          );
        })}
      </ul>
      <AnimatePresence>
        {step >= 7 && (
          <m.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.5, ease }} className="m-3 mt-0 rounded-2xl p-4 flex items-center justify-between gap-4 text-white" style={{ background: "var(--mx-grad)" }}>
            <div><p className="text-[11px] font-medium uppercase tracking-wider opacity-85">Decision</p><p className="font-medium mt-0.5">Confirm Dubai Opera by Dec 8</p></div>
            <span className="rounded-full bg-black/80 px-4 py-2 text-sm whitespace-nowrap">Confirm</span>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function Team({ look }: { look: Look }) {
  const { ref, st } = useCycle(3);
  return (
    <div ref={ref} className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4 [&>*]:min-w-0">
      {TEAM.map((a, i) => {
        const s = st(i);
        return (
          <m.div key={a.name} whileHover={{ y: -6 }} transition={{ duration: 0.25 }} className="mx-card p-4 flex flex-col">
            <div className="grid place-items-center rounded-[calc(var(--mx-r)-10px)] pt-7 pb-4" style={{ background: "radial-gradient(circle at 50% 80%, color-mix(in srgb, var(--mx-acc) 22%, transparent), transparent 70%), var(--mx-card2)" }}>
              <Buddy kind={a.kind} state={s} size={120} />
            </div>
            <p className="mt-4 font-medium text-sm leading-tight">{a.name}</p>
            <p className="mx-dim text-xs mt-1">{a.role}</p>
            <div className="mt-3"><Status s={s} /></div>
          </m.div>
        );
      })}
      <div className="rounded-[var(--mx-r)] border border-dashed mx-ln mx-dim min-h-[200px] flex flex-col items-center justify-center gap-3 hover:text-[var(--mx-fg)] hover:border-[var(--mx-fg)] transition-colors">
        <span className="grid place-items-center size-11 rounded-full border border-current"><Plus size={18} /></span>
        <span className="text-sm font-medium">Add agent</span>
      </div>
    </div>
  );
}

export function ModernLanding({ look }: { look: Look }) {
  return (
    <MotionRoot>
      <main className={`mx mx-${look} min-h-dvh overflow-x-clip relative`}>
        <div aria-hidden="true" className="mx-gridbg absolute inset-x-0 top-0 h-[760px] pointer-events-none" />
        <Nav />
        {look === "stage" ? <StageHero /> : <StudioHero />}
        <div className="px-5 md:px-10 max-w-7xl mx-auto pt-16 md:pt-24 pb-16 md:pb-24"><Reveal><ProductWindow /></Reveal></div>

        <section className="px-5 md:px-10 max-w-7xl mx-auto -mt-4 pb-10 flex flex-wrap items-center gap-2 text-sm">
          <span className="mx-dim mr-2">Built for</span>
          {["Galas", "Product launches", "Conferences", "Weddings", "Brand activations", "Festivals"].map((t) => <span key={t} className="mx-card !shadow-none !rounded-full px-3.5 py-1.5 font-medium">{t}</span>)}
        </section>

        {/* team */}
        <section id="team" className="relative px-5 md:px-10 max-w-7xl mx-auto py-16 md:py-24">
          <Reveal>
            <p className={`${label} mx-acc`}>Your digital team</p>
            <h2 className="mt-3 text-4xl md:text-5xl font-semibold tracking-[-0.04em] leading-[1.02] max-w-3xl">Add an agent. Group them. Let them work.</h2>
            <p className="mx-dim mt-5 max-w-xl leading-relaxed">Each agent is a digital employee with one job: concepts, vendors, run-of-show, client updates. Put them on an event and they coordinate, work through the night and bring you decisions.</p>
          </Reveal>
          <div className="mt-10"><Team look={look} /></div>
        </section>

        {/* run of show */}
        <section className="px-5 md:px-10 max-w-7xl mx-auto pb-16 md:pb-24">
          <p className={`${label} mx-acc`}>Run-of-show</p>
          <h2 className="mt-3 text-4xl md:text-5xl font-semibold tracking-[-0.04em] leading-[1.05] max-w-3xl">From load-in to strike, someone owns every cue.</h2>
          <p className="mx-dim mt-5 max-w-xl leading-relaxed">The crew builds the show-day timeline from your brief, assigns every slot and flags the risks before the doors open.</p>
          <div className="mt-10 mx-card p-4 md:p-6">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 [&>*]:min-w-0">
              {[["08:00", "Load-in", "Dock slots confirmed with 3 vendors", "budget"], ["14:00", "Sound check", "AV rider matched to the venue spec", "show"], ["18:30", "Doors", "Guest list and VIP arrivals briefed", "comms"], ["20:00", "Show", "Cue sheet locked, 14 cues, 2 backups", "show"], ["23:30", "Strike", "Crew call and vendor sign-off", "boss"]].map(([t, n, d, k], i) => (
                <div key={t} className="rounded-2xl bg-[var(--mx-card2)] p-4 relative">
                  <div className="flex items-center justify-between"><span className="font-num text-sm font-semibold">{t}</span><span className={`size-2 rounded-full ${i < 2 ? "bg-[var(--mx-acc)]" : "bg-[var(--mx-line)]"}`} /></div>
                  <p className="mt-3 font-semibold tracking-[-0.01em]">{n}</p>
                  <p className="mx-dim text-[13px] mt-1 leading-snug min-h-[36px]">{d}</p>
                  <p className="mt-3 text-[12px] mx-dim font-medium">Owner: {({ budget: "Budget & Vendors", show: "Run-of-Show", comms: "Client Comms", boss: "Boss" } as Record<string, string>)[k]}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* steps */}
        <section className="px-5 md:px-10 max-w-7xl mx-auto pb-16 md:pb-24 grid md:grid-cols-3 gap-4 [&>*]:min-w-0">
          {[["1", "Brief", "Drop in the client brief, venue notes and budget. Every agent reads it once and shares one memory."], ["2", "Crew", "Agents draft concepts, request vendor quotes, build the run-of-show and prepare the client update."], ["3", "Decide", "One inbox of decisions: vendor options with costs and a recommendation. You make the call."]].map(([n, t, d]) => (
            <Reveal key={n}><div className="mx-card p-7 h-full"><span className="grid place-items-center size-9 rounded-full text-sm font-semibold text-white" style={{ background: "var(--mx-grad)" }}>{n}</span><h3 className="mt-6 text-2xl font-semibold tracking-[-0.02em]">{t}</h3><p className="mx-dim mt-2 leading-relaxed">{d}</p></div></Reveal>
          ))}
        </section>

        {/* features */}
        <section id="features" className="px-5 md:px-10 max-w-7xl mx-auto pb-16 md:pb-24">
          <p className={`${label} mx-acc`}>Features</p>
          <h2 className="mt-3 text-4xl md:text-5xl font-semibold tracking-[-0.04em]">Built for how events run</h2>
          <div className="mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 [&>*]:min-w-0">
            {features.map(([t, d], i) => (
              <Reveal key={t} >
                <div className="mx-card p-7 h-full min-h-[180px]"><span className="text-xs mx-dim font-medium">0{i + 1}</span><h3 className="mt-5 text-xl font-semibold tracking-[-0.02em]">{t}</h3><p className="mx-dim text-sm mt-2 leading-relaxed max-w-md">{d}</p></div>
              </Reveal>
            ))}
          </div>
        </section>

        {/* open source */}
        <section id="open-source" className="px-5 md:px-10 max-w-7xl mx-auto pb-16 md:pb-24">
          <div className="mx-card p-7 md:p-12 grid md:grid-cols-12 gap-10 items-center [&>*]:min-w-0">
            <div className="md:col-span-6">
              <p className={`${label} mx-acc`}>Open source</p>
              <h2 className="mt-3 text-4xl md:text-5xl font-semibold tracking-[-0.04em] leading-[1.04]">Read the code. Run it yourself.</h2>
              <p className="mx-dim mt-4 leading-relaxed max-w-md">Cuedelta is built in the open. Browse the source, follow along, file an issue or star the repo.</p>
              <div className="mt-6 flex flex-col sm:flex-row gap-3">
                <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--mx-fg)] text-[var(--mx-bg)] px-5 h-12 font-medium hover:opacity-85 transition"><GithubMark /> View on GitHub</a>
                <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full border mx-ln px-5 h-12 font-medium hover:bg-[var(--mx-card2)] transition"><Star size={15} /> Star the repo</a>
              </div>
            </div>
            <div className="md:col-span-6 rounded-2xl bg-[#0c0b12] text-[#f1f0f7] p-5 font-num text-[13px] leading-7 overflow-x-auto">
              <p className="text-[11px] uppercase tracking-wider opacity-55 mb-2">terminal</p>
              {["git clone " + REPO_URL, "cd crew && npm install", "cp .env.example .env.local", "npm run dev"].map((l) => <div key={l} className="whitespace-nowrap"><span className="text-[#ff7a4d]">$</span> {l}</div>)}
            </div>
          </div>
        </section>

        {/* pricing */}
        <section id="pricing" className="px-5 md:px-10 max-w-7xl mx-auto pb-16 md:pb-24">
          <p className={`${label} mx-acc`}>Pricing</p>
          <h2 className="mt-3 text-4xl md:text-5xl font-semibold tracking-[-0.04em]">Priced like a tool</h2>
          <p className="mx-dim mt-3 max-w-lg">Start free, upgrade when your agency grows. Founding pricing while we are in early access.</p>
          <p className="mt-2 max-w-xl text-sm mx-dim"><span className="font-medium text-[var(--mx-fg)]">What is a credit?</span> One credit meters one unit of agent work: a reply, a draft, a card. Every run shows its cost in the app.</p>
          <div className="mt-10 grid md:grid-cols-3 gap-4 [&>*]:min-w-0">
            {plans.map((p) => (
              <div key={p.n} className={`mx-card p-7 flex flex-col ${p.hot ? "!border-[var(--mx-acc)] ring-1 ring-[var(--mx-acc)]" : ""}`}>
                <div className="flex items-center justify-between"><h3 className="font-medium text-lg">{p.n}</h3>{p.hot && <span className="rounded-full px-2.5 py-1 text-[11px] font-medium text-white" style={{ background: "var(--mx-grad)" }}>Most popular</span>}</div>
                <p className="text-5xl font-semibold tracking-[-0.04em] mt-5">{p.p}{p.per && <span className="text-base font-normal mx-dim">{p.per}</span>}</p>
                <p className="text-xs mx-dim mt-1">{p.sub}</p>
                <ul className="text-sm space-y-2.5 mt-6 mb-8 flex-1">{p.li.map((l) => <li key={l} className="flex gap-2"><span className="mx-acc">✓</span>{l}</li>)}</ul>
                <Link href={p.href} className={`text-center rounded-full px-4 h-12 inline-flex items-center justify-center font-medium transition ${p.hot ? "text-white" : "border mx-ln hover:bg-[var(--mx-card2)]"}`} style={p.hot ? { background: "var(--mx-grad)" } : undefined}>{p.cta}</Link>
              </div>
            ))}
          </div>
        </section>

        {/* cta */}
        <section className="px-5 md:px-10 max-w-7xl mx-auto pb-16">
          <div className="mx-card p-8 md:p-16 text-center relative overflow-hidden">
            <h2 className="text-4xl md:text-5xl font-semibold tracking-[-0.04em] leading-[1.05] max-w-3xl mx-auto">Your next show gets a crew, <span className="mx-grad-text">not a chatbot.</span></h2>
            <p className="mx-dim mt-5 max-w-xl mx-auto">Free for your first event: a starter crew of up to 5 agents, 200 starting credits, Today inbox, work board and shared memory.</p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <Link href="/signup" className="group inline-flex items-center justify-center gap-2 rounded-full px-7 h-12 font-medium text-white" style={{ background: "var(--mx-grad)" }}>Start free <ArrowRight size={16} className="transition-transform group-hover:translate-x-1" /></Link>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center gap-2 rounded-full border mx-ln px-6 h-12 font-medium hover:bg-[var(--mx-card2)] transition"><GithubMark /> GitHub</a>
            </div>
          </div>
        </section>
        <section className="px-5 md:px-10 max-w-7xl mx-auto pb-16 md:pb-24">
          <div className="mx-card p-8 md:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <h2 className="text-2xl md:text-3xl font-semibold tracking-[-0.03em] leading-[1.1]">Not starting today? <span className="mx-grad-text">Join the waitlist.</span></h2>
              <p className="mx-dim mt-2 max-w-md text-[15px]">We let agencies in gradually. One email when your invite is ready, with founding pricing locked in. No spam.</p>
            </div>
            <WaitlistInline />
          </div>
        </section>
        <footer className="border-t mx-ln">
          <div className="max-w-7xl mx-auto px-5 md:px-10 py-8 flex flex-wrap items-center justify-between gap-4 text-sm mx-dim">
            <Logo size={14} />
            <p>Built by Eventech LLC</p>
            <GithubLink className="hover:text-[var(--mx-fg)] transition" />
            <a href="mailto:help@eventech.cloud" className="hover:text-[var(--mx-fg)] transition">help@eventech.cloud</a>
            <Link href="/login" className="hover:text-[var(--mx-fg)] transition">Log in</Link>
          </div>
        </footer>
      </main>
    </MotionRoot>
  );
}
