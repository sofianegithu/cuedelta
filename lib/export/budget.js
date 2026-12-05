// Shared budget-row expansion for client surfaces (PDF, share page, client room).
// Handles both flat budget lines (content.total) and nested breakdowns
// (content.lines[]), and drops rows with no usable number.

function numOrNull(v) {
  if (v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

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
  for (const m of items) {
    const c = (m.content ?? {});
    const fb = titleTotal(m.title);
    const currency = String(c.currency ?? fb?.currency ?? "");
    const updated = m.updated_at ? new Date(m.updated_at).toLocaleDateString("en-GB") : "";
    if (Array.isArray(c.lines) && c.lines.length) {
      for (const ln of c.lines) {
        const total = numOrNull(ln?.total);
        if (total == null || total <= 0) continue;
        rows.push({
          title: String(ln.item ?? m.title),
          category: String(ln.category ?? ""),
          qty: numOrNull(ln.qty),
          unit_cost: numOrNull(ln.unit_cost),
          total,
          currency,
          note: "",
          updated,
        });
      }
      continue;
    }
    const total = numOrNull(c.total) ?? fb?.total ?? null;
    if (total == null || total <= 0) continue;
    rows.push({
      title: cleanTitle(m.title),
      category: String(c.category ?? ""),
      qty: numOrNull(c.qty),
      unit_cost: numOrNull(c.unit_cost),
      total,
      currency,
      note: c.note ? String(c.note) : c.notes ? String(c.notes) : "",
      updated,
    });
  }
  return rows;
}
