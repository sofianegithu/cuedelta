// Shared budget-row expansion for client surfaces (PDF, share page, client room).
// Handles both flat budget lines (content.total) and nested breakdowns
// (content.lines[]), and drops rows with no usable number.

function numOrNull(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const ACRONYMS = new Set(["av", "pr", "vip", "ar", "vr", "led", "f&b", "fb", "it", "hr", "dj", "mc", "sfx", "pa"]);
/** "av" -> "AV", "catering" -> "Catering". */
export function formatCategory(c) {
  const s = String(c ?? "").trim();
  if (!s) return "";
  return s.split(/\s+/).map((w) => (ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase().replace("FB", "F&B") : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(" ");
}

const ROLLUP_RE = /post-cut budget|revised budget|total budget|all-in|envelope|allocation|exposure|budget ceiling|hard ceiling|scenario|draft|total|working budget/i;
const EXCLUDED_RE = /unfundable|not fundable|rejected|declined|uplift|delta|alternative|option [a-z]\b|\bvs\b/i;

function cleanTitle(t) {
  return String(t ?? "").replace(/\s*\(total[^)]*\)\s*$/i, "");
}

function titleTotal(t) {
  const m = /\(total\s+([0-9][0-9,.]*)\s*([A-Z]{3})\)/i.exec(String(t ?? ""));
  return m ? { total: Number(m[1].replace(/[,\s]/g, "")), currency: m[2].toUpperCase() } : null;
}

/**
 * items: [{title, content, updated_at?}] (type budget_line).
 * Returns flat rows: [{title, category, qty, unit_cost, total, currency, note, updated}].
 */
export function expandBudgetItems(items) {
  const rows = [];
  const rollups = [];
  const kept = []; // flat items kept so far (sorted newest first): a reworded older title is a superseded version
  const words = (t) => new Set(String(t ?? "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2));
  const similar = (a, b) => { const x = words(a), y = words(b); if (!x.size || !y.size) return false; let n = 0; for (const w of x) if (y.has(w)) n++; return n / Math.min(x.size, y.size) >= 0.6; };
  // Expand one breakdown only: prefer the newest lines[] item that also carries a
  // top-level total (a self-contained current draft); older drafts of the same
  // budget would otherwise double the displayed number.
  const sorted = [...items].sort((a, b) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")));
  const withLines = sorted.filter((m) => Array.isArray((m.content ?? {}).lines) && (m.content ?? {}).lines.length);
  const expandTarget = withLines.find((m) => (numOrNull((m.content ?? {}).total) ?? 0) > 0) ?? withLines[0] ?? null;
  for (const m of sorted) {
    const c = (m.content ?? {});
    const fb = titleTotal(m.title);
    const currency = String(c.currency ?? fb?.currency ?? "");
    const updated = m.updated_at ? new Date(m.updated_at).toLocaleDateString("en-GB") : "";
    if (m === expandTarget) {
      for (const ln of c.lines) {
        const total = numOrNull(ln?.total);
        if (total == null || total <= 0) continue;
        rows.push({
          title: String(ln.item ?? m.title),
          category: formatCategory(ln.category),
          qty: numOrNull(ln.qty),
          unit_cost: numOrNull(ln.unit_cost),
          total,
          currency,
          note: "",
          updated,
        });
      }
      const contingency = numOrNull(c.contingency);
      if (contingency != null && contingency > 0) {
        const pctLabel = numOrNull(c.contingency_pct);
        rows.push({
          title: `Contingency${pctLabel ? ` (${pctLabel}%)` : ""}`,
          category: "Contingency",
          qty: null,
          unit_cost: null,
          total: contingency,
          currency,
          note: "",
          updated,
        });
      }
      continue;
    }
    if (withLines.includes(m)) continue; // older breakdown draft: skip entirely
    const total = numOrNull(c.total) ?? fb?.total ?? null;
    if (total == null || total <= 0) continue;
    // Rejected options, uplifts and alternatives are not part of the committed budget.
    if (EXCLUDED_RE.test(String(m.title ?? ""))) continue;
    if (!ROLLUP_RE.test(String(m.title ?? ""))) {
      if (kept.some((t) => similar(t, m.title))) continue;
      kept.push(m.title);
    }
    // No breakdown: scenario/rollup totals (envelope, allocation, all-in) are shown only
    // as a fallback below, never added to real line items.
    if (!expandTarget && ROLLUP_RE.test(String(m.title ?? ""))) { rollups.push(m); continue; }
    // With a breakdown on screen, a flat item that reads like a rollup or scenario total
    // (all-in, exposure, ceiling, delta, draft) or is as big as the breakdown would double-count.
    if (expandTarget) {
      const base = numOrNull((expandTarget.content ?? {}).subtotal) ?? numOrNull((expandTarget.content ?? {}).total) ?? 0;
      if (/all-in|exposure|ceiling|delta|draft|scenario|total|estimate\b/i.test(String(m.title ?? "")) || (base > 0 && total >= base * 0.5)) continue;
    }
    rows.push({
      title: cleanTitle(m.title),
      category: formatCategory(c.category),
      qty: numOrNull(c.qty),
      unit_cost: numOrNull(c.unit_cost),
      total,
      currency,
      note: c.note ? String(c.note) : c.notes ? String(c.notes) : "",
      updated,
    });
  }
  const rowsSum = rows.reduce((a, r) => a + (r.total ?? 0), 0);
  const topRollup = rollups[0] ? (numOrNull((rollups[0].content ?? {}).total) ?? titleTotal(rollups[0].title)?.total ?? 0) : 0;
  // Only small add-on lines (VAT, fees) next to a much larger working budget: lead with the budget.
  if (!expandTarget && rows.length > 0 && rollups.length && topRollup > 0 && rowsSum < topRollup * 0.5) {
    rows.unshift({ title: cleanTitle(rollups[0].title), category: formatCategory((rollups[0].content ?? {}).category), qty: null, unit_cost: null, total: topRollup, currency: String((rollups[0].content ?? {}).currency ?? rows[0].currency ?? ""), note: "", updated: "" });
  }
  if (!expandTarget && rows.length === 0 && rollups.length) {
    // Only rollup items exist: show the newest one as a single row (rollups are sorted newest first).
    const m = rollups[0];
    const c = m.content ?? {};
    const fb = titleTotal(m.title);
    rows.push({
      title: cleanTitle(m.title),
      category: formatCategory(c.category),
      qty: null,
      unit_cost: null,
      total: numOrNull(c.total) ?? fb?.total ?? 0,
      currency: String(c.currency ?? fb?.currency ?? ""),
      note: c.note ? String(c.note) : c.notes ? String(c.notes) : "",
      updated: m.updated_at ? new Date(m.updated_at).toLocaleDateString("en-GB") : "",
    });
  }
  return rows;
}
