import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { buildRecapPdf } from "@/lib/export/recap-pdf.js";
import { cleanClientProse, clientExcerpt, dedupeSimilar, extractTitle, isInternalChatter } from "@/lib/export/clean.js";
import { buildBudgetXlsx, buildRunOfShowXlsx } from "@/lib/export/xlsx.js";

export const runtime = "nodejs";

function safeName(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "project";
}

interface MemRow { type: string; title: string; content: Record<string, unknown> | null; updated_at: string }

function budgetLine(m: MemRow) {
  const c = (m.content ?? {}) as Record<string, unknown>;
  const fb = /\(total\s+([0-9][0-9,.]*)\s*([A-Z]{3})\)/i.exec(m.title);
  return {
    title: m.title.replace(/\s*\(total[^)]*\)\s*$/i, ""),
    category: String(c.category ?? ""),
    qty: c.qty != null ? Number(c.qty) : null,
    unit_cost: c.unit_cost != null ? Number(c.unit_cost) : null,
    total: c.total != null && Number.isFinite(Number(c.total)) ? Number(c.total) : fb ? Number(fb[1].replace(/[,\s]/g, "")) : null,
    currency: String(c.currency ?? fb?.[2]?.toUpperCase() ?? ""),
    note: c.note ? String(c.note) : "",
    updated: new Date(m.updated_at).toLocaleDateString("en-GB"),
  };
}

function timelineDetail(m: MemRow): string {
  const c = (m.content ?? {}) as Record<string, unknown>;
  if (c.detail) return String(c.detail);
  if (c.text) return String(c.text);
  const parts = [c.time, c.owner, c.notes].filter(Boolean).map(String);
  return parts.join(" - ");
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return Response.json({ error: "Not signed in" }, { status: 401 });

  // Exports are a paid-plan feature (pricing page: Studio and up).
  const admin = getAdminSupabase();
  const { data: agencyRow } = await admin.from("agencies").select("plan, name").eq("id", member.agency_id).single();
  if (((agencyRow?.plan as string | undefined) ?? "pilot") === "pilot") {
    return Response.json({ error: "Exports are part of Studio. Upgrade to download recaps and budgets." }, { status: 403 });
  }
  const agencyName = String(agencyRow?.name ?? "Your agency");

  const url = new URL(req.url);
  const type = url.searchParams.get("type") ?? "recap";
  const style = ["a", "b", "c"].includes(url.searchParams.get("style") ?? "") ? (url.searchParams.get("style") as string) : "a";

  const { data: project } = await supabase.from("projects").select("id, name, event_type, created_at").eq("id", projectId).single();
  if (!project) return Response.json({ error: "Project not found" }, { status: 404 });
  const { data: memory } = await supabase
    .from("memory_items")
    .select("type, title, content, updated_at")
    .eq("project_id", projectId)
    .order("type")
    .order("title");

  const items = (memory ?? []) as MemRow[];
  const fileBase = `${safeName(project.name)}-${type}`;
  const meta = { projectName: project.name as string, agencyName, exportedOn: new Date() };

  if (type === "budget") {
    const lines = items.filter((m) => m.type === "budget_line").map(budgetLine);
    const buf = await buildBudgetXlsx(lines, meta);
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileBase}.xlsx"`,
      },
    });
  }

  if (type === "runofshow") {
    const entries = items
      .filter((m) => m.type === "timeline")
      .map((m) => ({ title: m.title, detail: timelineDetail(m), updated: new Date(m.updated_at).toLocaleDateString("en-GB") }));
    const buf = await buildRunOfShowXlsx(entries, meta);
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileBase}.xlsx"`,
      },
    });
  }

  // recap PDF: pull room outputs for summary + concepts, cards for decisions
  const [{ data: outputs }, { data: cards }] = await Promise.all([
    supabase
      .from("events")
      .select("kind, body, department, created_at")
      .eq("project_id", projectId)
      .eq("kind", "agent_output")
      .order("id", { ascending: false })
      .limit(40),
    supabase
      .from("cards")
      .select("kind, title, body, recommendation, status, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const outs = (outputs ?? []) as { body: string; department: string | null }[];
  const isDebate = (b: string) => /^\s*\[(debate|round)/i.test(b) || /\u00b7\s*round\s*\d/i.test(b.slice(0, 40));
  const bossSummary = outs.find((o) => o.department === "boss" && !isDebate(o.body) && !isInternalChatter(o.body))?.body ?? "";
  const brief = items.find((m) => m.type === "brief");
  const summary = clientExcerpt(bossSummary, 500) || clientExcerpt(String(((brief?.content ?? {}) as Record<string, unknown>).text ?? ""), 500);

  const creativeBodies = dedupeSimilar(outs.filter((o) => o.department === "creative" && !isDebate(o.body) && !isInternalChatter(o.body)).map((o) => o.body));
  const pitches = creativeBodies.filter((b) => /concept|theme|experience/i.test(b));
  const concepts = (pitches.length ? pitches : creativeBodies).slice(0, 3).map((raw, i) => ({
    title: extractTitle(raw, `Concept ${i + 1}`),
    body: clientExcerpt(raw, 420),
    recommended: i === 0,
  }));

  const openDecisions = (cards ?? []).filter((c) => c.status === "open").map((c) => ({
    title: String(c.title),
    context: cleanClientProse(String(/^opt-\d+$/.test(String(c.recommendation ?? "")) ? c.body ?? "" : c.recommendation ?? c.body ?? "")).replace(/^(.{155,}?)\s\S*$/, "$1…"),
  }));
  const nextSteps: string[] = [];
  if (openDecisions.length) nextSteps.push(`Approve or revise the ${openDecisions.length} open decision${openDecisions.length > 1 ? "s" : ""} in the project room.`);
  if (items.some((m) => m.type === "budget_line")) nextSteps.push("Confirm the budget totals and assumptions with the client.");
  nextSteps.push("Send this recap to the client for feedback and approval.");
  nextSteps.push("Lock the run of show once the concept and budget are approved.");

  const buf = await buildRecapPdf(
    {
      agencyName,
      projectName: project.name,
      eventType: project.event_type,
      exportedOn: new Date(),
      summary,
      concepts,
      budgetLines: items.filter((m) => m.type === "budget_line").map(budgetLine).filter((l) => l.total == null || l.total > 0),
      timeline: items.filter((m) => m.type === "timeline").map((m) => ({ title: m.title, detail: timelineDetail(m) })),
      openDecisions,
      nextSteps,
    },
    style
  );

  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${fileBase}.pdf"`,
    },
  });
}
