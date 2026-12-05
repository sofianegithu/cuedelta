// Agency-grade XLSX exports (budget workbook + run-of-show sheet) via exceljs:
// styled headers, grouped categories, subtotals, totals, contingency,
// assumptions sheet, number formats. Warm cream + orange design language.
import ExcelJS from "exceljs";
import { stripInternalNoise } from "./clean.js";
import { formatCategory } from "./budget.js";

const INK = "FF1F1C17";
const DIM = "FF6B6355";
const CREAM = "FFF6F3ED";
const ROW_ALT = "FFF1ECE3";
const ACCENT = "FFC45B38";
const WHITE = "FFFFFFFF";

const FONT = "Helvetica";

function headerCell(cell) {
  cell.font = { name: FONT, bold: true, color: { argb: WHITE }, size: 10 };
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
  cell.alignment = { vertical: "middle" };
  cell.border = { bottom: { style: "thin", color: { argb: INK } } };
}

function titleBlock(ws, title, subtitle, cols) {
  ws.spliceRows(1, 0, [], []);
  ws.getRow(1).height = 26;
  ws.getRow(2).height = 16;
  const t = ws.getCell(1, 1);
  t.value = title;
  t.font = { name: FONT, bold: true, size: 15, color: { argb: INK } };
  const s = ws.getCell(2, 1);
  s.value = subtitle;
  s.font = { name: FONT, size: 9, color: { argb: DIM } };
  for (let c = 1; c <= cols; c++) {
    ws.getCell(1, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: CREAM } };
    ws.getCell(2, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: CREAM } };
  }
  ws.getRow(4).height = 18;
}

/**
 * Budget workbook. lines: [{title, category, qty, unit_cost, total, currency, note}]
 * meta: {projectName, agencyName, exportedOn}
 */
export async function buildBudgetXlsx(allLines, meta) {
  const lines = allLines.filter((l) => l.total == null || Number(l.total) > 0); // hide 0 placeholders
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.agencyName;
  const ws = wb.addWorksheet("Budget", { views: [{ state: "frozen", ySplit: 5 }] });

  const anyQty = lines.some((l) => l.qty != null);
  const anyUnit = lines.some((l) => l.unit_cost != null);
  const headers = ["Item", "Category", ...(anyQty ? ["Qty"] : []), ...(anyUnit ? ["Unit cost"] : []), "Total", "Currency", "Updated"];
  const widths = [anyQty || anyUnit ? 36 : 46, 14, ...(anyQty ? [7] : []), ...(anyUnit ? [14] : []), 16, 9, 12];
  const totalCol = headers.indexOf("Total") + 1;
  const curCol = headers.indexOf("Currency") + 1;
  ws.columns = widths.map((w) => ({ width: w }));
  ws.getRow(3).values = headers;
  ws.getRow(3).eachCell(headerCell);
  titleBlock(ws, `Budget - ${meta.projectName}`, `Prepared by ${meta.agencyName} - ${meta.exportedOn.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, headers.length);

  const groups = new Map();
  for (const l of lines) {
    const cat = (l.category || "other").toLowerCase();
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat).push(l);
  }

  let r = 5;
  const totals = new Map();
  const moneyFmt = (cur) => `"${cur ?? ""}" #,##0`;
  for (const [cat, items] of [...groups.entries()].sort()) {
    const catRow = ws.getRow(r);
    catRow.getCell(1).value = formatCategory(cat);
    catRow.getCell(1).font = { name: FONT, bold: true, size: 10, color: { argb: ACCENT } };
    catRow.height = 17;
    r++;
    let subByCur = new Map();
    items.forEach((l, i) => {
      const row = ws.getRow(r);
      row.values = [
        stripInternalNoise(String(l.title ?? "").replace(/\s*\(total[^)]*\)\s*$/i, "")),
        "",
        ...(anyQty ? [l.qty != null ? Number(l.qty) : ""] : []),
        ...(anyUnit ? [l.unit_cost != null ? Number(l.unit_cost) : ""] : []),
        l.total != null && Number.isFinite(Number(l.total)) ? Number(l.total) : "",
        l.currency ?? "",
        l.updated ?? "",
      ];
      const cur = l.currency;
      if (anyUnit && l.unit_cost != null) row.getCell(totalCol - 2).numFmt = moneyFmt(cur);
      if (Number.isFinite(Number(l.total))) row.getCell(totalCol).numFmt = moneyFmt(cur);
      row.getCell(totalCol).font = { name: FONT, bold: true, size: 10, color: { argb: INK } };
      if (i % 2 === 1) row.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ROW_ALT } }; });
      row.height = 16;
      if (Number.isFinite(Number(l.total)) && cur) {
        subByCur.set(cur, (subByCur.get(cur) ?? 0) + Number(l.total));
        totals.set(cur, (totals.get(cur) ?? 0) + Number(l.total));
      }
      r++;
    });
    for (const [cur, sum] of subByCur) {
      const row = ws.getRow(r);
      row.getCell(1).value = `Subtotal - ${formatCategory(cat)}`;
      row.getCell(totalCol).value = Math.round(sum * 100) / 100;
      row.getCell(totalCol).numFmt = moneyFmt(cur);
      row.getCell(curCol).value = cur;
      row.eachCell((c) => {
        c.font = { name: FONT, bold: true, size: 9.5, color: { argb: DIM } };
        c.border = { top: { style: "hair", color: { argb: DIM } } };
      });
      row.height = 16;
      r++;
    }
    r++;
  }

  for (const [cur, sum] of totals) {
    const contingency = Math.round(sum * 0.1 * 100) / 100;
    const grand = Math.round((sum + contingency) * 100) / 100;
    const rows = [
      ["Subtotal", sum],
      ["Contingency (10%)", contingency],
      [`TOTAL (${cur})`, grand],
    ];
    for (const [label, val] of rows) {
      const row = ws.getRow(r);
      row.getCell(1).value = label;
      row.getCell(totalCol).value = val;
      row.getCell(totalCol).numFmt = moneyFmt(cur);
      row.getCell(curCol).value = cur;
      const isTotal = label.startsWith("TOTAL");
      row.eachCell((c) => {
        c.font = { name: FONT, bold: true, size: isTotal ? 11 : 10, color: isTotal ? { argb: WHITE } : { argb: INK } };
        if (isTotal) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ACCENT } };
      });
      row.height = isTotal ? 20 : 16;
      r++;
    }
  }

  // assumptions sheet
  const as = wb.addWorksheet("Assumptions");
  as.columns = [{ width: 30 }, { width: 90 }];
  as.getRow(1).values = ["Item", "Assumption"];
  as.getRow(1).eachCell(headerCell);
  let ar = 2;
  for (const l of lines) {
    if (!l.note) continue;
    as.getRow(ar).values = [stripInternalNoise(String(l.title ?? "").replace(/\s*\(total[^)]*\)\s*$/i, "")), stripInternalNoise(String(l.note))];
    as.getRow(ar).getCell(2).alignment = { wrapText: true, vertical: "top" };
    ar++;
  }
  if (ar === 2) as.getRow(2).values = ["-", "No assumptions recorded yet."];

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/**
 * Run of show workbook. entries: [{title, detail, updated}]
 */
export async function buildRunOfShowXlsx(entries, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.agencyName;
  const ws = wb.addWorksheet("Run of show", { views: [{ state: "frozen", ySplit: 5 }] });
  ws.columns = [{ width: 7 }, { width: 38 }, { width: 80 }, { width: 12 }];
  ws.getRow(3).values = ["#", "Segment", "Details", "Updated"];
  ws.getRow(3).eachCell(headerCell);
  titleBlock(ws, `Run of show - ${meta.projectName}`, `Prepared by ${meta.agencyName} - ${meta.exportedOn.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}`, 4);

  let r = 5;
  entries.forEach((e, i) => {
    const row = ws.getRow(r);
    row.values = [i + 1, e.title, e.detail ?? "", e.updated ?? ""];
    row.getCell(1).font = { name: FONT, bold: true, size: 10, color: { argb: ACCENT } };
    row.getCell(2).font = { name: FONT, bold: true, size: 10, color: { argb: INK } };
    row.getCell(3).alignment = { wrapText: true, vertical: "top" };
    row.getCell(3).font = { name: FONT, size: 10, color: { argb: DIM } };
    if (i % 2 === 1) row.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: ROW_ALT } }; });
    row.height = 20;
    r++;
  });
  if (!entries.length) ws.getRow(5).values = ["", "No timeline entries yet", "", ""];

  return Buffer.from(await wb.xlsx.writeBuffer());
}
