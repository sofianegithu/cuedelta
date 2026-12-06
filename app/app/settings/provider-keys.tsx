"use client";

import { useEffect, useState } from "react";
import { KeyRound, Check, X, Loader2, ExternalLink } from "lucide-react";

interface ProviderSpec { id: string; label: string; defaultBaseUrl: string; keyPlaceholder: string; docsUrl: string; keyOptional?: boolean; custom?: boolean; hint?: string }
interface Configured { provider: string; masked: string; base_url: string; status: string; last_error: string | null }

export function ProviderKeys({ isManager }: { isManager: boolean }) {
  const [providers, setProviders] = useState<ProviderSpec[]>([]);
  const [configured, setConfigured] = useState<Configured[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});

  async function load() {
    const res = await fetch("/api/providers");
    if (!res.ok) return;
    const j = await res.json();
    setProviders(j.providers ?? []);
    setConfigured(j.configured ?? []);
  }
  useEffect(() => { if (isManager) load(); }, [isManager]);
  if (!isManager) return null;

  const confBy = (id: string) => configured.find((c) => c.provider === id);

  async function save(id: string) {
    setBusy(id);
    const res = await fetch("/api/providers", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ provider: id, api_key: key, base_url: baseUrl }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    if (res.ok) { setNote({ ...note, [id]: "Saved. Test it to confirm." }); setKey(""); load(); }
    else setNote({ ...note, [id]: j.error ?? "Save failed" });
  }

  async function test(id: string, useForm: boolean) {
    setBusy(`test-${id}`);
    const res = await fetch("/api/providers/test", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(useForm ? { provider: id, api_key: key, base_url: baseUrl } : { provider: id }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(null);
    setNote({ ...note, [id]: j.ok ? "Connection works." : (j.detail ?? j.error ?? "Test failed") });
    load();
  }

  async function remove(id: string) {
    setBusy(id);
    await fetch(`/api/providers?provider=${id}`, { method: "DELETE" });
    setBusy(null);
    setOpen(null);
    load();
  }

  return (
    <section className="panel p-6">
      <h2 className="text-sm font-medium mb-1 flex items-center gap-2"><KeyRound size={15} /> Model providers</h2>
      <p className="text-xs text-dim mb-4">Bring your own API keys. Keys stay on the server and are never shown in full.</p>
      <ul className="space-y-2">
        {providers.map((p) => {
          const conf = confBy(p.id);
          const expanded = open === p.id;
          return (
            <li key={p.id} className="hairline rounded-xl px-3 py-2.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`w-2 h-2 rounded-full ${conf?.status === "ok" ? "bg-[var(--ok)]" : conf?.status === "failed" ? "bg-[var(--danger)]" : "bg-[var(--faint)]"}`} aria-hidden />
                <span className="text-sm font-medium">{p.label}</span>
                {conf && <span className="text-[11px] font-num text-faint">{conf.masked}</span>}
                <span className="flex-1" />
                <a href={p.docsUrl} target="_blank" rel="noreferrer" className="text-[11px] text-dim flex items-center gap-0.5 hover:underline">
                  {p.keyOptional ? "Docs" : "Get a key"} <ExternalLink size={10} />
                </a>
                <button
                  type="button"
                  onClick={() => { setOpen(expanded ? null : p.id); setKey(""); setBaseUrl(conf?.base_url ?? p.defaultBaseUrl); }}
                  className="text-xs px-2.5 py-1 rounded-lg hairline hover:bg-[var(--panel-raised)]"
                >
                  {expanded ? "Close" : conf ? "Edit" : p.keyOptional ? "Set up" : "Add key"}
                </button>
              </div>
              {conf?.status === "failed" && !expanded && (
                <p className="text-[11px] text-[var(--danger)] mt-1.5">{conf.last_error ?? "Last test failed"}</p>
              )}
              {expanded && (
                <div className="mt-3 space-y-2">
                  {p.hint && <p className="text-[11px] text-dim">{p.hint}</p>}
                  <input
                    type="password"
                    value={key}
                    onChange={(e) => setKey(e.target.value)}
                    placeholder={conf ? `Replace key (${conf.masked})` : p.keyPlaceholder}
                    aria-label={`${p.label} API key`}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm font-num"
                  />
                  <input
                    type="url"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder={p.defaultBaseUrl}
                    aria-label={`${p.label} base URL`}
                    className="w-full px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm font-num"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      disabled={busy !== null || (key.trim().length < 8 && !p.keyOptional) || (p.custom && !baseUrl.trim())}
                      onClick={() => save(p.id)}
                      className="text-xs px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white disabled:opacity-40"
                    >
                      {busy === p.id ? <Loader2 size={12} className="animate-spin" /> : "Save"}
                    </button>
                    <button
                      type="button"
                      disabled={busy !== null || (!conf && key.trim().length < 8 && !(p.keyOptional && baseUrl.trim()))}
                      onClick={() => test(p.id, key.trim().length >= 8 || !!(p.keyOptional && baseUrl.trim()))}
                      className="text-xs px-3 py-1.5 rounded-lg hairline hover:bg-[var(--panel-raised)] disabled:opacity-40"
                    >
                      {busy === `test-${p.id}` ? <Loader2 size={12} className="animate-spin" /> : "Test connection"}
                    </button>
                    {conf && (
                      <button type="button" disabled={busy !== null} onClick={() => remove(p.id)} className="text-xs px-3 py-1.5 rounded-lg text-[var(--danger)] disabled:opacity-40">
                        Remove
                      </button>
                    )}
                    {note[p.id] && (
                      <span className="text-[11px] text-dim flex items-center gap-1">
                        {note[p.id].includes("works") || note[p.id].includes("Saved") ? <Check size={11} className="text-[var(--ok)]" /> : <X size={11} className="text-[var(--danger)]" />}
                        {note[p.id]}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
