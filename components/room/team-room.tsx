"use client";
import { Md } from "./md";
import { EmailDraftCard } from "./email-draft-card";
import { roleOf } from "@/lib/agents/starter-library";

import { DecisionTray } from "./decision-tray";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { DEPARTMENT_META } from "@/lib/agents/starter-library";
import { usePresence } from "./use-presence";
import { AgentAvatar, WorkingDots } from "./agent-avatar";
import { SendHorizonal, AtSign, Check, ListChecks, BarChart3, LineChart, HelpCircle, Table2, ShieldCheck, Globe, Square, Paperclip, Share2 } from "lucide-react";
import { safeBlocks, type Block } from "@/lib/blocks";

export interface RoomEvent {
  id: number;
  kind: string;
  author_member: string | null;
  author_agent: string | null;
  department: string | null;
  body: string;
  citations: string[];
  model_id: string | null;
  credits: number | null;
  blocks: unknown;
  created_at: string;
}

export interface RoomAgent {
  id: string;
  name: string;
  department: string;
}

interface Props {
  projectId: string;
  initialEvents: RoomEvent[];
  agents: RoomAgent[];
  memberNames: Record<string, string>;
  canPost: boolean;
  canDecide?: boolean;
}

export function TeamRoom({ projectId, initialEvents, agents, memberNames, canPost, canDecide = false }: Props) {
  const [events, setEvents] = useState<RoomEvent[]>(initialEvents);
  const [draft, setDraft] = useState("");
  const [addressTo, setAddressTo] = useState(""); // "" = whole room, otherwise an agent id
  const [sending, setSending] = useState(false);
  const [announce, setAnnounce] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { running: polled, phases } = usePresence(projectId, 2500);
  const initialIds = useRef(new Set(initialEvents.map((e) => e.id)));
  const [notice, setNotice] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uploadFile = useCallback(async (file: File) => {
    if (uploading) return;
    setUploading(true);
    setNotice(null);
    try {
      if (file.size > 4 * 1024 * 1024) {
        setNotice("Files are limited to 4 MB for now.");
        return;
      }
      const buf = await file.arrayBuffer();
      let bin = "";
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
      const res = await fetch(`/api/projects/${projectId}/files`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: file.name, mime: file.type, data: btoa(bin) }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(j.error ?? "The upload failed. Try again.");
        return;
      }
      setNotice(`${file.name} is in the room. Mention an agent to work with it.`);
    } catch {
      setNotice("The upload failed. Try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }, [uploading, projectId]);

  const shareProject = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/share`, { method: "POST" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        setNotice(j.error ?? "Could not create the share link.");
        return;
      }
      setShareUrl(j.url as string);
      await navigator.clipboard.writeText(j.url).catch(() => {});
      setNotice("Read-only link ready below. It works for 30 days.");
    } catch {
      setNotice("Could not create the share link.");
    }
  }, [projectId]);

  const revokeShare = useCallback(async () => {
    try {
      const res = await fetch(`/api/projects/${projectId}/share`, { method: "DELETE" });
      if (res.ok) {
        setShareUrl(null);
        setNotice("Share link revoked. Old links no longer open.");
      } else {
        setNotice("Could not revoke the link. Try again.");
      }
    } catch {
      setNotice("Could not revoke the link. Try again.");
    }
  }, [projectId]);
  // Agents we just sent work to: shown as working immediately, cleared when they reply or after 2 minutes.
  const [pending, setPending] = useState<Record<string, number>>({});
  const running = useMemo(() => [...new Set([...polled, ...Object.keys(pending)])], [polled, pending]);
  const thinkingAgents = agents.filter((a) => running.includes(a.id));
  useEffect(() => {
    window.dispatchEvent(new CustomEvent("room:pending", { detail: Object.keys(pending) }));
  }, [pending]);
  useEffect(() => {
    if (!Object.keys(pending).length) return;
    const t = setInterval(() => setPending((p) => Object.fromEntries(Object.entries(p).filter(([, at]) => Date.now() - at < 120000))), 5000);
    return () => clearInterval(t);
  }, [pending]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!thinkingAgents.length) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [thinkingAgents.length]);

  // Client drafts: only the newest draft per department stays open; older ones fold away.
  const supersededIds = useMemo(() => {
    const out = new Set<number>();
    const isDraft = (b: string) => /^\W*(draft for team review|status update for the team|draft)/i.test(b);
    const lastBy = new Map<string, number>();
    for (const e of events) if (e.kind === "agent_output" && e.department === "clientcomms" && isDraft(e.body)) lastBy.set(e.department, e.id);
    for (const e of events) if (e.kind === "agent_output" && e.department === "clientcomms" && isDraft(e.body) && lastBy.get(e.department) !== e.id) out.add(e.id);
    return out;
  }, [events]);
  const agentById = useMemo(() => new Map(agents.map((a) => [a.id, a])), [agents]);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    const channel = supabase
      .channel(`room-${projectId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "events", filter: `project_id=eq.${projectId}` },
        (payload) => {
          const row = payload.new as RoomEvent;
          setEvents((prev) => (prev.some((e) => e.id === row.id) ? prev : [...prev, row]));
          if (row.author_agent) setPending((p) => { if (!(row.author_agent! in p)) return p; const n = { ...p }; delete n[row.author_agent!]; return n; });
          if (row.kind === "agent_output") {
            const a = agentById.get(row.author_agent ?? "");
            setAnnounce(`${a?.name ?? "An agent"} posted an update`);
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [projectId, agentById]);

  // Polling fallback: if the realtime socket is blocked, the room still updates.
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/projects/${projectId}/messages`);
        if (!res.ok) return;
        const j = (await res.json()) as { events?: RoomEvent[] };
        if (j.events) {
          setEvents((prev) => {
            const seen = new Set(prev.map((e) => e.id));
            const fresh = j.events!.filter((e) => !seen.has(e.id));
            const replied = fresh.map((e) => e.author_agent).filter(Boolean) as string[];
            if (replied.length) setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !replied.includes(id))));
            return fresh.length ? [...prev, ...fresh] : prev;
          });
        }
      } catch {
        // ignore transient failures
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [projectId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [events.length, thinkingAgents.length]);

  const send = useCallback(async (override?: string, agentOverride?: string) => {
    const text = (override ?? draft).trim();
    if (!text || sending) return;
    setSending(true);
    if (override === undefined) setDraft("");
    // Who will pick this up: the addressed agent, or @mentioned departments/names.
    const lower = text.toLowerCase();
    const to = agentOverride ?? addressTo;
    const targets = to
      ? [to]
      : agents.filter((a) => lower.includes(`@${a.department}`) || lower.includes(`@${a.name.toLowerCase().split(" ")[0]}`)).map((a) => a.id);
    if (targets.length) setPending((p) => ({ ...p, ...Object.fromEntries(targets.map((id) => [id, Date.now()])) }));
    const res = await fetch(`/api/projects/${projectId}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: text, ...(to ? { agentId: to } : {}) }),
    });
    if (res.status === 401) { window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`; return; }
    if (!res.ok) {
      setPending((p) => Object.fromEntries(Object.entries(p).filter(([id]) => !targets.includes(id))));
      if (override === undefined) setDraft(text);
      setNotice(res.status === 429 ? "You are sending a lot at once. Give it a few seconds and try again." : "That did not send. Your words are still in the box, so just press send again.");
    } else {
      setNotice(null);
    }
    setSending(false);
  }, [draft, sending, projectId, addressTo, agents]);

  const stop = useCallback(async () => {
    setStopping(true);
    try {
      await fetch(`/api/projects/${projectId}/stop`, { method: "POST" });
      setPending({});
    } catch {
      setNotice("Could not stop right now. Try again in a moment.");
    }
    setStopping(false);
  }, [projectId]);

  const started = events.some((e) => e.kind === "message" || e.kind === "agent_output");
  const grow = (el: HTMLTextAreaElement) => {
    el.style.height = "0px";
    el.style.height = `${Math.min(160, Math.max(started ? 44 : 76, el.scrollHeight))}px`;
  };
  const picker = (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5" role="radiogroup" aria-label="Address a specific agent">
      <button type="button" role="radio" aria-checked={!addressTo} onClick={() => setAddressTo("")}
        className={`shrink-0 inline-flex items-center gap-1.5 rounded-full pl-1 pr-2.5 py-1 text-xs transition ${!addressTo ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium ring-1 ring-[var(--accent)]/50" : "text-dim hover:bg-[var(--panel-raised)]"}`}>
        <AtSign size={13} aria-hidden /> The room
      </button>
      {agents.map((a) => (
        <button key={a.id} type="button" role="radio" aria-checked={addressTo === a.id} onClick={() => setAddressTo(addressTo === a.id ? "" : a.id)}
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full pl-1 pr-2.5 py-1 text-xs transition ${addressTo === a.id ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium ring-1 ring-[var(--accent)]/50" : "text-dim hover:bg-[var(--panel-raised)]"}`}>
          <AgentAvatar name={a.name} department={roleOf(a)} size={20} /> {a.name}
        </button>
      ))}
    </div>
  );
  const composerBody = (
    <>
      {picker}
      <textarea maxLength={4000}
        aria-describedby="composer-count"
        value={draft}
        onChange={(e) => { setDraft(e.target.value); grow(e.target); }}
        onFocus={(e) => grow(e.target)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            send();
          }
        }}
        rows={started ? 1 : 2}
        placeholder={
          addressTo
            ? `Message ${agentById.get(addressTo)?.name ?? "this agent"} directly. Shift+Enter for a new line.`
            : "Message the room, or pick an agent above. Shift+Enter for a new line."
        }
        aria-label="Message the team room"
        className="w-full bg-transparent px-1 py-2 text-base md:text-sm resize-none outline-none placeholder:text-faint"
        style={{ minHeight: started ? 44 : 76, maxHeight: 160 }}
      />
      <div className="flex items-center gap-1.5 pt-1 border-t border-[var(--border)]/60">
        <input ref={fileInputRef} type="file" className="hidden" aria-hidden
          accept=".txt,.md,.csv,.pdf,.docx,.png,.jpg,.jpeg"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadFile(f); }} />
        <button type="button" onClick={() => fileInputRef.current?.click()} disabled={uploading} aria-label="Attach a file"
          title="Attach a file (PDF, Word, text, CSV, PNG, JPG - 4 MB max)"
          className="p-2 rounded-lg text-dim hover:text-[var(--text)] hover:bg-[var(--panel-raised)] disabled:opacity-40 transition active:scale-95">
          {uploading ? <span className="block size-4 rounded-full border-2 border-current/40 border-t-current animate-spin" /> : <Paperclip size={16} />}
        </button>
        {canDecide && (
          <button type="button" onClick={() => void shareProject()} aria-label="Share a read-only link" title="Copy a read-only link for clients"
            className="p-2 rounded-lg text-dim hover:text-[var(--text)] hover:bg-[var(--panel-raised)] transition active:scale-95">
            <Share2 size={16} />
          </button>
        )}
        <span className="flex-1" />
        <button type="submit" disabled={sending || !draft.trim()} aria-label="Send"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)] text-white text-sm font-medium pl-3.5 pr-4 py-2 shadow-sm hover:brightness-105 disabled:opacity-40 disabled:shadow-none transition active:scale-95">
          {sending ? <span className="block size-4 rounded-full border-2 border-white/40 border-t-white animate-spin" /> : <SendHorizonal size={15} />}
          Send
        </button>
      </div>
    </>
  );
  const composer = canPost ? (
        <form
          className={`rounded-2xl bg-[var(--panel-raised)] hairline p-3 transition-shadow focus-within:ring-2 focus-within:ring-[var(--accent)]/35 focus-within:border-[var(--accent)]/60 ${started ? "m-3 mt-2 shadow-sm" : "w-full max-w-2xl mx-auto shadow-md"}`}
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          {composerBody}
        </form>
  ) : null;

  return (
    <div className="flex flex-col h-full min-h-0">
      <div aria-live="polite" className="sr-only">{announce}</div>
      <div ref={listRef} className="flex-1 overflow-y-auto px-4 md:px-6 py-5" role="log" aria-label="Team room">
        <div className="mx-auto w-full max-w-3xl space-y-5">
        {!started && canPost && (
          <div className="min-h-[55vh] flex flex-col items-center justify-center gap-5 py-6">
            <div className="text-center max-w-md">
              <h3 className="font-title text-3xl mb-2">What should the crew start on?</h3>
              <p className="text-dim text-sm">Tell them what you need in plain words. The right agent picks it up, and anything that needs your yes shows up here to approve.</p>
            </div>
            {composer}
            <div className="flex flex-wrap justify-center gap-2 max-w-2xl">
              {[
                "@creative Give me 3 concept directions for this event",
                "@budget Build a first budget breakdown with the main vendor lines",
                "@runofshow Draft a first run-of-show timeline",
                "@clientcomms Draft a kickoff note to the client",
              ].map((t) => (
                <button key={t} type="button" onClick={() => setDraft(t)}
                  className="text-xs px-3 py-2 rounded-full hairline text-dim hover:text-[var(--text)] hover:bg-[var(--panel-raised)] transition text-left">
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
        {events.map((e) => supersededIds.has(e.id) ? (
          <details key={e.id} className="text-xs text-faint pl-14">
            <summary className="cursor-pointer select-none">Earlier client draft, replaced by a newer one</summary>
            <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed">{e.body}</p>
          </details>
        ) : (
          <RoomEventRow key={e.id} event={e} agent={e.author_agent ? agentById.get(e.author_agent) : undefined}
            authorName={e.author_member ? memberNames[e.author_member] ?? "You" : undefined}
            live={!initialIds.current.has(e.id)}
            projectId={projectId}
            canDecide={canDecide}
            onAnswer={canPost ? (text, agentId) => send(text, agentId) : undefined} />
        ))}
        </div>
        {thinkingAgents.map((a) => {
          const since = pending[a.id];
          const secs = since ? Math.max(0, Math.floor((now - since) / 1000)) : null;
          return (
            <article key={`thinking-${a.id}`} className="flex gap-3 items-end" aria-label={`${a.name} is working`}>
              <AgentAvatar name={a.name} department={roleOf(a)} working size={44} />
              <div className="panel rounded-2xl rounded-bl-md px-4 py-3 flex items-center gap-3" style={{ background: "var(--accent-soft)", borderColor: "var(--accent)" }}>
                <WorkingDots />
                <span className="text-sm text-dim">
                  {phases[a.id] === "searching" ? `${a.name} is searching the web` : phases[a.id] === "writing" ? `${a.name} is writing it up` : `${a.name} is working`}
                  {secs !== null && secs >= 3 ? ` · ${secs}s` : "…"}
                </span>
                {canPost && (
                  <button type="button" onClick={stop} disabled={stopping} aria-label="Stop"
                    className="ml-1 inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-full hairline hover:bg-[var(--panel-raised)] transition disabled:opacity-50">
                    <Square size={10} aria-hidden /> Stop
                  </button>
                )}
              </div>
            </article>
          );
        })}
        <div ref={bottomRef} />
      </div>

      {shareUrl && (
        <div className="mx-3 mb-2 panel-raised hairline rounded-xl p-3 text-xs space-y-2">
          <p className="font-medium">Read-only link for clients</p>
          <p className="break-all text-dim select-all">{shareUrl}</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => { void navigator.clipboard.writeText(shareUrl).then(() => setNotice("Link copied.")); }}
              className="px-3 py-1.5 rounded-lg hairline hover:bg-[var(--panel-raised)]">Copy</button>
            <button type="button" onClick={() => void revokeShare()}
              className="px-3 py-1.5 rounded-lg hairline text-[var(--danger)] hover:bg-[var(--panel-raised)]">Revoke</button>
            <button type="button" onClick={() => setShareUrl(null)} aria-label="Close share link"
              className="ml-auto px-2 py-1.5 rounded-lg text-dim hover:bg-[var(--panel-raised)]">Close</button>
          </div>
        </div>
      )}
      {notice && (
        <p role="status" className="mx-4 mb-2 text-xs rounded-lg px-3 py-2 bg-[var(--accent-soft)] text-dim flex items-start justify-between gap-3">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-faint hover:text-[var(--text)]" aria-label="Dismiss">Dismiss</button>
        </p>
      )}
      {canPost && started && (
        <div className="border-t border-[var(--border)] bg-[var(--panel)]/60">
          <div className="mx-auto w-full max-w-3xl">
            <DecisionTray projectId={projectId} canDecide={canDecide} refreshKey={events.length} />
            {composer}
          </div>
        </div>
      )}
    </div>
  );
}

function RoomEventRow({
  event,
  agent,
  authorName,
  onAnswer,
  live = false,
  projectId = "",
  canDecide = false,
}: {
  event: RoomEvent;
  agent?: RoomAgent;
  authorName?: string;
  onAnswer?: (text: string, agentId?: string) => void;
  live?: boolean;
  projectId?: string;
  canDecide?: boolean;
}) {
  const meta = DEPARTMENT_META[agent ? roleOf(agent) : (event.department ?? "")] ?? DEPARTMENT_META.custom;
  const time = new Date(event.created_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const blocks = safeBlocks(event.blocks);

  if (event.kind === "system" || event.kind === "handoff" || event.kind === "memory_change") {
    const isDispatch = event.body.startsWith("Boss →");
    return (
      <p className={`text-center text-xs py-1 ${isDispatch ? "text-dim font-medium" : "text-faint"}`}>
        {event.kind === "handoff" ? "⇢ " : ""}{event.kind === "memory_change" && agent ? `${agent.name} · ` : ""}{event.body} · <span suppressHydrationWarning>{time}</span>
      </p>
    );
  }

  if (event.kind === "file" || blocks.some((b) => b.type === "file")) {
    const fb = blocks.find((b) => b.type === "file");
    const sizeKb = fb ? Math.max(1, Math.round(fb.size / 1024)) : null;
    return (
      <article className="flex gap-3">
        <span className="w-10 h-10 mt-0.5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-medium bg-[var(--panel-raised)] text-dim" aria-hidden>
          {(authorName ?? "?").slice(0, 2).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <header className="flex items-baseline gap-2 flex-wrap">
            <span className="text-sm font-medium">{authorName}</span>
            <span className="text-[10px] text-faint" suppressHydrationWarning>{time}</span>
          </header>
          <div className="panel-raised hairline rounded-xl p-3 mt-1.5 max-w-md flex items-center gap-3">
            <Paperclip size={16} className="text-[var(--accent)] shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{fb?.name ?? "File"}</p>
              <p className="text-xs text-faint">{sizeKb ? `${sizeKb} KB · ` : ""}agents can read it from the room</p>
            </div>
            {fb && projectId && (
              <a href={`/api/projects/${projectId}/files?path=${encodeURIComponent(fb.path)}`}
                className="text-xs px-2.5 py-1.5 rounded-lg hairline text-dim hover:text-[var(--text)] hover:bg-[var(--panel)] transition shrink-0">
                Open
              </a>
            )}
          </div>
        </div>
      </article>
    );
  }

  const isAgent = !!event.author_agent;
  const showDept = isAgent && meta.label.toLowerCase() !== (agent?.name ?? "").toLowerCase();
  return (
    <article className="flex gap-3" style={{ ["--dept-color" as string]: meta.hue }}>
      {isAgent ? (
        <AgentAvatar name={agent?.name ?? "Agent"} department={agent ? roleOf(agent) : (event.department ?? "custom")} size={44} />
      ) : (
        <span className="w-10 h-10 mt-0.5 rounded-full shrink-0 flex items-center justify-center text-[11px] font-medium bg-[var(--panel-raised)] text-dim" aria-hidden>
          {(authorName ?? "?").slice(0, 2).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <header className="flex items-baseline gap-2 flex-wrap">
          <span className="text-sm font-medium">{isAgent ? agent?.name ?? "Agent" : authorName}</span>
          {showDept && (
            <span className="text-[10px] uppercase tracking-wide" style={{ color: meta.hue }}>{meta.label}</span>
          )}
          <span className="text-[10px] text-faint" suppressHydrationWarning>{time}</span>
          {event.credits != null && Number(event.credits) > 0 && (
            <span className="text-[10px] font-num text-faint hairline rounded px-1.5 py-0.5">
              {Number(event.credits).toFixed(2)} cr
            </span>
          )}
        </header>
        <div dir="auto" className={`text-sm mt-1.5 leading-relaxed msg-body ${
          isAgent
            ? "panel hairline rounded-xl rounded-tl-sm px-4 py-3 break-words"
            : "inline-block rounded-2xl rounded-tl-md bg-[var(--accent-soft)] px-3.5 py-2 whitespace-pre-wrap break-words"
        }`}>
          {isAgent && event.body.startsWith("[Debate") && (
            <span className="not-prose inline-block text-[9px] font-bold tracking-[0.1em] uppercase rounded px-1.5 py-0.5 mb-1.5 bg-[var(--accent-soft)] text-[var(--accent)]">
              {event.body.startsWith("[Debate settled]") ? "Debate settled" : "Debate"}
            </span>
          )}{" "}
          {isAgent && live ? <TypedIn text={event.body.replace(/^\[Debate[^\]]*\]\s*/, "")} /> : isAgent ? <Md text={event.body.replace(/^\[Debate[^\]]*\]\s*/, "")} /> : event.body.replace(/^\[Debate[^\]]*\]\s*/, "")}
        </div>
        {blocks.map((b, i) => (
          <BlockCard key={i} block={b} onAnswer={onAnswer} projectId={projectId} canDecide={canDecide} agentId={event.author_agent ?? undefined} />
        ))}
        {event.citations?.length > 0 && (
          <div className="flex gap-1.5 mt-2 flex-wrap">
            <span className="text-[10px] hairline rounded px-1.5 py-0.5 text-faint">Based on {event.citations.length} project note{event.citations.length === 1 ? "" : "s"}</span>
          </div>
        )}
      </div>
    </article>
  );
}

function BlockCard({ block, onAnswer, projectId, canDecide, agentId }: { block: Block; onAnswer?: (text: string, agentId?: string) => void; projectId: string; canDecide: boolean; agentId?: string }) {
  const [picked, setPicked] = useState<string | null>(null);

  if (block.type === "table") {
    return (
      <div className="panel-raised hairline rounded-xl p-3 mt-2 max-w-lg overflow-x-auto">
        <div className="flex items-center gap-2 mb-2">
          <Table2 size={15} className="text-[var(--accent)]" aria-hidden />
          <p className="text-sm font-medium">{block.title}</p>
        </div>
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr>{block.columns.map((c, i) => <th key={i} className={`text-left text-[11px] uppercase tracking-wide text-faint font-medium pb-1.5 pr-3 ${i > 0 ? "text-right" : ""}`}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {block.rows.map((r, ri) => (
              <tr key={ri} className="border-t border-[var(--border)]">
                {block.columns.map((_, ci) => <td key={ci} className={`py-1.5 pr-3 ${ci > 0 ? "text-right font-num" : ""}`}>{r[ci] ?? ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  if (block.type === "sources") {
    return (
      <div className="flex gap-1.5 mt-2 flex-wrap" aria-label="Sources">
        {block.items.map((it, i) => {
          let host = "";
          try { host = new URL(it.url).hostname.replace(/^www\./, ""); } catch { /* ignore */ }
          return (
            <a key={i} href={it.url} target="_blank" rel="noopener noreferrer" title={it.title}
              className="inline-flex items-center gap-1.5 text-[11px] hairline rounded-full px-2.5 py-1 text-dim hover:text-[var(--text)] hover:bg-[var(--panel-raised)] transition max-w-[16rem]">
              <Globe size={11} aria-hidden className="shrink-0" /><span className="font-num shrink-0">{i + 1}</span><span className="truncate">{host || it.title}</span>
            </a>
          );
        })}
      </div>
    );
  }

  if (block.type === "options") {
    return (
      <div className="mt-2 max-w-lg">
        <p className="text-sm font-medium mb-2">{block.title}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {block.options.map((o) => (
            <OptionCard key={o.label} option={o} picked={picked} onPick={(t) => { setPicked(o.label); onAnswer?.(t, agentId); }} disabled={!onAnswer} />
          ))}
        </div>
      </div>
    );
  }

  if (block.type === "email_draft") return <EmailDraftCard block={block} projectId={projectId} canDecide={canDecide} />;

  if (block.type === "approval") {
    return <ApprovalCard block={block} projectId={projectId} canDecide={canDecide} agentId={agentId} onAnswer={onAnswer} />;
  }

  if (block.type === "question") {
    return (
      <div className="panel-raised hairline rounded-xl p-3 mt-2 max-w-md">
        <div className="flex items-start gap-2">
          <HelpCircle size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden />
          <p className="text-sm">{block.text}</p>
        </div>
        <div className="flex gap-2 mt-2.5 flex-wrap">
          {block.options.map((opt) => (
            <button
              key={opt}
              type="button"
              disabled={!onAnswer || picked !== null}
              onClick={() => {
                setPicked(opt);
                onAnswer?.(opt);
              }}
              className={`text-xs px-3 py-1.5 rounded-lg hairline transition ${
                picked === opt
                  ? "bg-[var(--accent)] text-white border-transparent"
                  : "hover:bg-[var(--panel-raised)] disabled:opacity-50"
              }`}
            >
              {picked === opt && <Check size={11} className="inline -mt-0.5 mr-1" aria-hidden />}
              {opt}
            </button>
          ))}
        </div>
      </div>
    );
  }

  if (block.type === "checklist") {
    return (
      <div className="panel-raised hairline rounded-xl p-3 mt-2 max-w-md">
        <div className="flex items-center gap-2 mb-1.5">
          <ListChecks size={15} className="text-[var(--accent)]" aria-hidden />
          <p className="text-sm font-medium">{block.title}</p>
        </div>
        <ul className="space-y-1">
          {block.items.map((item, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span
                className={`mt-0.5 w-4 h-4 rounded shrink-0 hairline flex items-center justify-center ${
                  item.checked ? "bg-[var(--accent)] text-white border-transparent" : ""
                }`}
                aria-hidden
              >
                {item.checked && <Check size={11} />}
              </span>
              <span className={item.checked ? "text-dim line-through" : ""}>{item.text}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (block.type !== "chart") return null;
  // chart
  const W = 460;
  const H = 170;
  const PAD_L = 8;
  const PAD_B = 34;
  const PAD_T = 30;
  const max = Math.max(...block.points.map((pt) => pt.value), 1);
  const innerW = W - PAD_L - 8;
  const innerH = H - PAD_T - PAD_B;
  const fmt = (v: number) =>
    `${block.unit ?? ""}${Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : v}`;
  const bars = block.kind === "bar";
  const step = innerW / block.points.length;
  const linePts = block.points
    .map((pt, i) => `${PAD_L + step * i + step / 2},${PAD_T + innerH - (pt.value / max) * innerH}`)
    .join(" ");
  return (
    <div className="panel-raised hairline rounded-xl p-3 mt-2 max-w-lg">
      <div className="flex items-center gap-2 mb-1">
        {bars ? <BarChart3 size={15} className="text-[var(--accent)]" aria-hidden /> : <LineChart size={15} className="text-[var(--accent)]" aria-hidden />}
        <p className="text-sm font-medium">{block.title}</p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`${block.title}: ${block.points.map((pt) => `${pt.label} ${fmt(pt.value)}`).join(", ")}`}>
        {block.points.map((pt, i) => {
          const cx = PAD_L + step * i + step / 2;
          const h = (pt.value / max) * innerH;
          return (
            <g key={i}>
              {bars ? (
                <rect
                  x={cx - Math.min(step * 0.32, 22)}
                  y={PAD_T + innerH - h}
                  width={Math.min(step * 0.64, 44)}
                  height={Math.max(h, 2)}
                  rx={3}
                  fill="var(--accent)"
                  opacity={0.85}
                />
              ) : (
                <circle cx={cx} cy={PAD_T + innerH - h} r={3.5} fill="var(--accent)" />
              )}
              <text x={cx} y={H - 18} textAnchor="middle" className="fill-[var(--dim)]" fontSize={10}>
                {pt.label.length > 12 ? `${pt.label.slice(0, 11)}…` : pt.label}
              </text>
              <text x={cx} y={PAD_T + innerH - h - 5} textAnchor="middle" className="fill-[var(--dim)]" fontSize={10}>
                {fmt(pt.value)}
              </text>
            </g>
          );
        })}
        {!bars && <polyline points={linePts} fill="none" stroke="var(--accent)" strokeWidth={2} />}
      </svg>
    </div>
  );
}

/** Reveals freshly arrived agent text over about a second, so a reply feels like it is being written. */
function TypedIn({ text }: { text: string }) {
  const [n, setN] = useState(() => (text.length > 1800 ? text.length : 0));
  useEffect(() => {
    if (n >= text.length) return;
    const step = Math.max(8, Math.ceil(text.length / 28));
    const t = setTimeout(() => setN((x) => Math.min(text.length, x + step)), 35);
    return () => clearTimeout(t);
  }, [n, text]);
  return <Md text={text.slice(0, n)} />;
}

function OptionCard({ option, picked, onPick, disabled }: { option: { label: string; detail?: string; price?: string }; picked: string | null; onPick: (text: string) => void; disabled: boolean }) {
  const [changing, setChanging] = useState(false);
  const [note, setNote] = useState("");
  const chosen = picked === option.label;
  return (
    <div className={`panel-raised hairline rounded-xl p-3 flex flex-col gap-2 ${chosen ? "ring-2 ring-[var(--accent)]" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium">{option.label}</p>
        {option.price && <span className="text-xs font-num text-dim shrink-0">{option.price}</span>}
      </div>
      {option.detail && <p className="text-xs text-dim">{option.detail}</p>}
      {changing ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) onPick(`Change on "${option.label}": ${note.trim()}`); setChanging(false); }}>
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change?" aria-label="What should change" className="flex-1 min-w-0 text-base md:text-xs rounded-lg px-2.5 py-1.5 bg-[var(--panel)] hairline" />
          <button type="submit" className="text-xs px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-white">Send</button>
        </form>
      ) : (
        <div className="flex gap-2 mt-auto">
          <button type="button" disabled={disabled || picked !== null} onClick={() => onPick(`Approved: ${option.label}`)}
            className={`text-xs px-3 py-1.5 rounded-lg transition ${chosen ? "bg-[var(--accent)] text-white" : "hairline hover:bg-[var(--panel)] disabled:opacity-50"}`}>
            {chosen ? "Approved" : "Approve"}
          </button>
          <button type="button" disabled={disabled || picked !== null} onClick={() => setChanging(true)} className="text-xs px-3 py-1.5 rounded-lg hairline text-dim hover:bg-[var(--panel)] disabled:opacity-50">Change</button>
        </div>
      )}
    </div>
  );
}

function ApprovalCard({ block, projectId, canDecide, agentId, onAnswer }: { block: Extract<Block, { type: "approval" }>; projectId: string; canDecide: boolean; agentId?: string; onAnswer?: (text: string, agentId?: string) => void }) {
  const [state, setState] = useState<"open" | "editing" | "saving" | "approved" | "revised" | "declined">("open");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function decide(decision: "approve" | "edit" | "decline") {
    setErr(null);
    setState("saving");
    const res = await fetch(`/api/projects/${projectId}/approvals`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: block.title, effect: block.effect, decision, note }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error ?? "That did not save. Try again.");
      setState(decision === "edit" ? "editing" : "open");
      return;
    }
    setState(decision === "approve" ? "approved" : decision === "edit" ? "revised" : "declined");
    onAnswer?.(decision === "approve" ? `Approved: ${block.title}` : decision === "edit" ? `Change before you do this (${block.title}): ${note.trim()}` : `Declined: ${block.title}. Do not do this.`, agentId);
  }
  const done = state === "approved" || state === "revised" || state === "declined";
  return (
    <div className="panel-raised hairline rounded-xl p-3 mt-2 max-w-md border-l-2 border-l-[var(--accent)]">
      <div className="flex items-start gap-2">
        <ShieldCheck size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" aria-hidden />
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wide text-faint">{block.effect === "spend" ? "Needs your approval · uses credits" : "Needs your approval · leaves Cuedelta"}</p>
          <p className="text-sm font-medium mt-0.5">{block.title}</p>
          {block.detail && <p className="text-xs text-dim mt-1">{block.detail}</p>}
          {block.cost && <p className="text-xs font-num text-dim mt-1">Cost: {block.cost}</p>}
        </div>
      </div>
      {done ? (
        <p className="text-xs mt-2.5 text-dim flex items-center gap-1.5"><Check size={12} aria-hidden /> {state === "approved" ? "Approved" : state === "revised" ? "Sent back with your changes" : "Declined"}. Logged.</p>
      ) : !canDecide ? (
        <p className="text-xs mt-2.5 text-faint">Waiting for a manager to approve this.</p>
      ) : state === "editing" ? (
        <form className="flex gap-2 mt-2.5" onSubmit={(e) => { e.preventDefault(); if (note.trim()) decide("edit"); }}>
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change?" aria-label="What should change" className="flex-1 min-w-0 text-base md:text-xs rounded-lg px-2.5 py-1.5 bg-[var(--panel)] hairline" />
          <button type="submit" className="text-xs px-2.5 py-1.5 rounded-lg bg-[var(--accent)] text-white">Send</button>
        </form>
      ) : (
        <div className="flex gap-2 mt-2.5 flex-wrap">
          <button type="button" disabled={state === "saving"} onClick={() => decide("approve")} className="text-xs px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white disabled:opacity-50">Approve</button>
          <button type="button" disabled={state === "saving"} onClick={() => setState("editing")} className="text-xs px-3 py-1.5 rounded-lg hairline hover:bg-[var(--panel)] disabled:opacity-50">Edit</button>
          <button type="button" disabled={state === "saving"} onClick={() => decide("decline")} className="text-xs px-3 py-1.5 rounded-lg hairline text-dim hover:bg-[var(--panel)] disabled:opacity-50">Decline</button>
        </div>
      )}
      {err && <p role="alert" className="text-xs mt-2 text-[var(--danger)]">{err}</p>}
    </div>
  );
}
