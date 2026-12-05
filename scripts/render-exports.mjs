// Local render of export builders with real project data (for style review only).
// Usage: node scripts/render-exports.mjs <projectId>
import { readFileSync, writeFileSync } from "fs";
import { buildRecapPdf } from "../lib/export/recap-pdf.js";
import { cleanClientProse, clientExcerpt, dedupeSimilar, extractTitle, isInternalChatter } from "../lib/export/clean.js";
import { buildBudgetXlsx, buildRunOfShowXlsx } from "../lib/export/xlsx.js";

const SB = "https://izcfqsqkdijfjgputjmn.supabase.co";
const KEY = readFileSync("/tmp/sbk", "utf8").trim();
const projectId = process.argv[2];

async function q(path) {
  const r = await fetch(`${SB}/rest/v1/${path}`, { headers: { apikey: KEY, authorization: `Bearer ${KEY}` } });
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json();
}

const [project] = await q(`projects?id=eq.${projectId}&select=id,name,event_type,agency_id`);
const [agency] = await q(`agencies?id=eq.${project.agency_id}&select=name`);
const memory = await q(`memory_items?project_id=eq.${projectId}&select=type,title,content,updated_at&order=type,title`);
const outputs = await q(`events?project_id=eq.${projectId}&kind=eq.agent_output&select=body,department&order=id.desc&limit=40`);
const cards = await q(`cards?project_id=eq.${projectId}&select=title,body,recommendation,status&order=created_at.desc&limit=30`);

const budgetLine = (m) => {
  const c = m.content ?? {};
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
};
const timelineDetail = (m) => {
  const c = m.content ?? {};
  if (c.detail) return String(c.detail);
  if (c.text) return String(c.text);
  return [c.time, c.owner, c.notes].filter(Boolean).map(String).join(" - ");
};

const isDebate = (b) => /^\s*\[(debate|round)/i.test(b) || /\u00b7\s*round\s*\d/i.test(b.slice(0, 40));
const boss = outputs.find((o) => o.department === "boss" && !isDebate(o.body) && !isInternalChatter(o.body))?.body ?? "";
const brief = memory.find((m) => m.type === "brief");
const summary = clientExcerpt(boss, 500) || clientExcerpt(String(brief?.content?.text ?? ""), 500);
const creativeBodies = dedupeSimilar(outputs.filter((o) => o.department === "creative" && !isDebate(o.body) && !isInternalChatter(o.body)).map((o) => o.body));
const pitches = creativeBodies.filter((b) => /concept|theme|experience/i.test(b));
const concepts = (pitches.length ? pitches : creativeBodies).slice(0, 3).map((raw, i) => {
  return { title: extractTitle(raw, `Concept ${i + 1}`), body: clientExcerpt(raw, 420), recommended: i === 0 };
});
const openDecisions = cards.filter((c) => c.status === "open").map((c) => ({ title: c.title, context: cleanClientProse(String(/^opt-\d+$/.test(String(c.recommendation ?? "")) ? c.body ?? "" : c.recommendation ?? c.body ?? "")).replace(/^(.{155,}?)\s\S*$/, "$1…") }));
const budgetLines = memory.filter((m) => m.type === "budget_line").map(budgetLine).filter((l) => l.total == null || l.total > 0);
const timeline = memory.filter((m) => m.type === "timeline").map((m) => ({ title: m.title, detail: timelineDetail(m) }));
const nextSteps = [
  openDecisions.length ? `Approve or revise the ${openDecisions.length} open decisions in the project room.` : null,
  budgetLines.length ? "Confirm the budget totals and assumptions with the client." : null,
  "Send this recap to the client for feedback and approval.",
  "Lock the run of show once the concept and budget are approved.",
].filter(Boolean);

const meta = { projectName: project.name, agencyName: agency.name, exportedOn: new Date() };
for (const style of ["a", "b", "c"]) {
  const buf = await buildRecapPdf({
    agencyName: agency.name, projectName: project.name, eventType: project.event_type, exportedOn: new Date(),
    summary, concepts, budgetLines, timeline, openDecisions, nextSteps,
  }, style);
  writeFileSync(`/tmp/recap-${style}.pdf`, buf);
  console.log(`recap-${style}.pdf`, buf.length);
}
writeFileSync("/tmp/budget.xlsx", await buildBudgetXlsx(budgetLines, meta));
writeFileSync("/tmp/runofshow.xlsx", await buildRunOfShowXlsx(timeline, meta));
console.log("xlsx done");
