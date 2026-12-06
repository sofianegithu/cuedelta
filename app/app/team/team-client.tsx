"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function TeamInviteForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("employee");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/team/invite", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? "Invite created. Send them the link below." : j.error ?? "Failed");
    if (res.ok) {
      setEmail("");
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
      <div className="flex-1 min-w-48">
        <label htmlFor="inv-email" className="block text-xs text-dim mb-1">Email</label>
        <input id="inv-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
          className="w-full px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm" />
      </div>
      <div>
        <label htmlFor="inv-role" className="block text-xs text-dim mb-1">Role</label>
        <select id="inv-role" value={role} onChange={(e) => setRole(e.target.value)}
          className="px-3 py-2 rounded-lg bg-[var(--panel-raised)] hairline text-sm">
          <option value="employee">Employee</option>
          <option value="manager">Manager</option>
        </select>
      </div>
      <button disabled={busy} className="px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm disabled:opacity-50">
        {busy ? "..." : "Create invite"}
      </button>
      {msg && <p role="alert" className={`w-full text-xs ${/^Invite created/.test(msg) ? "text-dim" : "text-[var(--danger)]"}`}>{msg}</p>}
    </form>
  );
}

export function RoleSelect({ memberId, role }: { memberId: string; role: string }) {
  const router = useRouter();
  async function change(next: string) {
    await fetch("/api/team/role", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ memberId, role: next }),
    });
    router.refresh();
  }
  return (
    <select value={role} onChange={(e) => change(e.target.value)} aria-label="Role"
      className="px-2 py-1 rounded-lg bg-[var(--panel-raised)] hairline text-xs shrink-0">
      <option value="employee">employee</option>
      <option value="manager">manager</option>
    </select>
  );
}

export function ProjectAssignForm({
  memberId,
  projects,
  current,
}: {
  memberId: string;
  projects: { id: string; name: string }[];
  current: { project_id: string; department: string | null }[];
}) {
  const router = useRouter();
  const [projectId, setProjectId] = useState("");
  const [department, setDepartment] = useState("creative");

  const assigned = new Set(current.map((c) => c.project_id));
  const available = projects.filter((p) => !assigned.has(p.id));
  if (available.length === 0 && current.length > 0) {
    return (
      <p className="text-[11px] text-faint mt-1">
        In: {current.length} project{current.length === 1 ? "" : "s"}
      </p>
    );
  }

  async function assign(e: React.FormEvent) {
    e.preventDefault();
    if (!projectId) return;
    await fetch("/api/team/assign", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ memberId, projectId, department }),
    });
    setProjectId("");
    router.refresh();
  }

  return (
    <form onSubmit={assign} className="flex flex-wrap items-center gap-2 mt-2">
      <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project"
        className="px-2 py-1 rounded-lg bg-[var(--panel-raised)] hairline text-xs max-w-40">
        <option value="">Add to project...</option>
        {available.map((p) => (
          <option key={p.id} value={p.id}>{p.name}</option>
        ))}
      </select>
      <select value={department} onChange={(e) => setDepartment(e.target.value)} aria-label="Department"
        className="px-2 py-1 rounded-lg bg-[var(--panel-raised)] hairline text-xs">
        <option value="creative">Creative</option>
        <option value="budget">Budget & Vendors</option>
        <option value="runofshow">Run-of-Show</option>
        <option value="clientcomms">Client Comms</option>
      </select>
      <button className="px-2.5 py-1 rounded-lg hairline text-xs hover:bg-[var(--panel-raised)]">Add</button>
    </form>
  );
}
