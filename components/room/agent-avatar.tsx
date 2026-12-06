"use client";

import { Buddy, type Kind } from "@/components/landing/buddy";

const KIND: Record<string, Kind> = { creative: "creative", budget: "budget", runofshow: "show", clientcomms: "comms", boss: "boss", vendor: "comms", custom: "custom" };

/** Agent avatar in the landing look: the 3D clay buddy for every agent; hired specialists get the recolored custom buddy. */
export function AgentAvatar({ name, department, working = false, queued = false, size = 40 }: { name: string; department: string; working?: boolean; queued?: boolean; size?: number }) {
  const kind = KIND[department] ?? "custom";
  return (
    <span className="relative inline-flex shrink-0 rounded-full" style={{ width: size, height: size }} aria-hidden>
      {working && <span className="absolute inset-[-3px] rounded-full border-2 border-[var(--accent)] opacity-60 animate-ping" />}
      <Buddy kind={kind} state={working ? "working" : "queued"} size={size} />
    </span>
  );
}

/** Three bouncing dots used in the "working" bubble. */
export function WorkingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-hidden>
      {[0, 1, 2].map((i) => <span key={i} className="typing-dot" style={{ animationDelay: `${i * 150}ms` }} />)}
    </span>
  );
}
