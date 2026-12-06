"use client";

import { useState } from "react";
import { Plug, Check } from "lucide-react";
import { MCP_PRESETS, presetConfig } from "@/lib/mcp-presets.js";

export function McpPresets({ isManager }: { isManager: boolean }) {
  const [copied, setCopied] = useState<string | null>(null);
  if (!isManager) return null;
  async function copy(id: string, text: string) {
    try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied(null), 1800); } catch { /* clipboard blocked */ }
  }
  return (
    <section className="panel p-6">
      <h2 className="text-sm font-medium mb-1 flex items-center gap-2"><Plug size={15} /> Tool servers (MCP) templates</h2>
      <p className="text-xs text-dim mb-4">Starting points for connecting your own tool servers. Copy a template and fill in your address. Cuedelta does not store tokens here: keep them on your server.</p>
      <ul className="space-y-2">
        {MCP_PRESETS.map((p: (typeof MCP_PRESETS)[number]) => (
          <li key={p.id} className="hairline rounded-xl px-3 py-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-medium">{p.name}</span>
              <span className="text-[11px] text-faint">{p.transport === "stdio" ? "Runs on your server" : "HTTP"}</span>
              <span className="flex-1" />
              <button type="button" onClick={() => void copy(p.id, presetConfig(p))} className="text-xs px-2.5 py-1 rounded-lg hairline hover:bg-[var(--panel-raised)] flex items-center gap-1">
                {copied === p.id ? <><Check size={11} className="text-[var(--ok)]" /> Copied</> : "Copy template"}
              </button>
            </div>
            <p className="text-xs text-dim mt-1">{p.about}</p>
            <p className="text-[11px] text-faint mt-0.5">Auth: {p.auth}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
