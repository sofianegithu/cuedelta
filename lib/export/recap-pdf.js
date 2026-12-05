// Agency-grade client recap PDF. One font family (Helvetica core set), warm
// cream + orange design language. Three visual styles ("a" editorial cover,
// "b" swiss memo, "c" dark band) share one body renderer.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { stripInternalNoise, cleanClientProse } from "./clean.js";

const C = {
  cream: rgb(0.976, 0.961, 0.937),
  ink: rgb(0.122, 0.11, 0.09),
  dim: rgb(0.42, 0.39, 0.34),
  faint: rgb(0.62, 0.585, 0.53),
  accent: rgb(0.769, 0.357, 0.22),
  white: rgb(1, 1, 1),
  hairline: rgb(0.87, 0.845, 0.8),
  rowAlt: rgb(0.965, 0.95, 0.925),
  dark: rgb(0.106, 0.098, 0.082),
};

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN = 56;
const CONTENT_W = PAGE_W - MARGIN * 2;

export { stripInternalNoise, cleanClientProse } from "./clean.js";

function wrap(text, font, size, maxW) {
  const words = String(text ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (font.widthOfTextAtSize(t, size) > maxW && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}

function fmtMoney(n, currency) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  return `${currency ?? ""} ${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`.trim();
}

/**
 * Build the recap PDF.
 * data: {
 *   agencyName, projectName, eventType, exportedOn (Date),
 *   summary, concepts: [{title, body, recommended}], budgetLines: [{title, category, qty, unit_cost, total, currency, note}],
 *   timeline: [{title, detail}], openDecisions: [string], nextSteps: [string]
 * }
 * style: "a" | "b" | "c"
 */
export async function buildRecapPdf(data, style = "a") {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const oblique = await pdf.embedFont(StandardFonts.HelveticaOblique);
  // Standard fonts only encode WinAnsi: map common symbols, drop the rest, so an arrow
  // or emoji in agent text can never crash the export.
  const winSafe = (t) => String(t ?? "")
    .replace(/[\u2192\u21D2\u27F6]/g, "->").replace(/[\u2190\u21D0]/g, "<-").replace(/[\u2194]/g, "<->")
    .replace(/[\u2265]/g, ">=").replace(/[\u2264]/g, "<=").replace(/[\u2248]/g, "~").replace(/[\u2713\u2714]/g, "OK").replace(/\u2717/g, "x")
    .replace(/[\u2009\u202F\u00A0]/g, " ")
    .replace(/[^\u0009\u000A\u0020-\u007E\u00A1-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026\u20AC\u2122]/g, "");
  for (const f of [font, bold, oblique]) {
    const enc = f.encodeText.bind(f), wid = f.widthOfTextAtSize.bind(f);
    f.encodeText = (t) => enc(winSafe(t));
    f.widthOfTextAtSize = (t, sz) => wid(winSafe(t), sz);
  }

  const ctx = { page: null, y: 0, pageNo: 0 };

  const newPage = (bg) => {
    ctx.page = pdf.addPage([PAGE_W, PAGE_H]);
    ctx.pageNo += 1;
    if (bg) ctx.page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: bg });
    ctx.y = PAGE_H - MARGIN;
    return ctx.page;
  };

  const ensure = (needed) => {
    if (ctx.y - needed < 64) newPage();
  };

  const text = (t, { size = 10, b = false, o = false, color = C.ink, gap = 4, indent = 0, maxW } = {}) => {
    const f = b ? bold : o ? oblique : font;
    const lines = wrap(t, f, size, (maxW ?? CONTENT_W) - indent);
    ensure(lines.length * (size + 3) + gap);
    for (const ln of lines) {
      ctx.page.drawText(ln, { x: MARGIN + indent, y: ctx.y - size, size, font: f, color });
      ctx.y -= size + 3;
    }
    ctx.y -= gap;
  };

  const rule = (color = C.hairline, thickness = 0.75, gapBefore = 2, gapAfter = 10) => {
    ctx.y -= gapBefore;
    ensure(thickness + gapAfter);
    ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE_W - MARGIN, y: ctx.y }, thickness, color });
    ctx.y -= gapAfter;
  };

  let sectionNo = 0;
  const section = (label) => {
    sectionNo += 1;
    ensure(54);
    ctx.y -= 8;
    if (style === "c") {
      ctx.page.drawRectangle({ x: MARGIN, y: ctx.y - 20, width: 26, height: 20, color: C.dark });
      ctx.page.drawText(String(sectionNo).padStart(2, "0"), { x: MARGIN + 7, y: ctx.y - 14, size: 9, font: bold, color: C.white });
      ctx.page.drawText(label.toUpperCase(), { x: MARGIN + 34, y: ctx.y - 13, size: 11.5, font: bold, color: C.ink });
    } else if (style === "b") {
      ctx.page.drawText(label.toUpperCase(), { x: MARGIN, y: ctx.y - 11, size: 10, font: bold, color: C.ink, characterSpacing: 1.6 });
      ctx.y -= 16;
      ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE_W - MARGIN, y: ctx.y }, thickness: 1.4, color: C.ink });
      ctx.y -= 12;
      return;
    } else {
      ctx.page.drawText(`${String(sectionNo).padStart(2, "0")}`, { x: MARGIN, y: ctx.y - 13, size: 11, font: bold, color: C.accent });
      ctx.page.drawText(label, { x: MARGIN + 26, y: ctx.y - 13, size: 13, font: bold, color: C.ink });
    }
    ctx.y -= 22;
    ctx.page.drawLine({ start: { x: MARGIN, y: ctx.y }, end: { x: PAGE_W - MARGIN, y: ctx.y }, thickness: 0.75, color: C.hairline });
    ctx.y -= 12;
  };

  // ---- covers -------------------------------------------------------------
  const dateStr = data.exportedOn.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  if (style === "a") {
    newPage(C.cream);
    ctx.page.drawRectangle({ x: 0, y: PAGE_H - 14, width: PAGE_W, height: 14, color: C.accent });
    ctx.y = PAGE_H - 240;
    text("PROJECT RECAP", { size: 10, b: true, color: C.accent, gap: 18 });
    for (const ln of wrap(data.projectName, bold, 40, CONTENT_W)) {
      ctx.page.drawText(ln, { x: MARGIN, y: ctx.y - 40, size: 40, font: bold, color: C.ink });
      ctx.y -= 48;
    }
    ctx.y -= 6;
    text(String(data.eventType ?? "Event").replaceAll("_", " "), { size: 14, color: C.dim, gap: 0 });
    ctx.y = 150;
    rule(C.accent, 1.4, 0, 14);
    text(`Prepared by ${data.agencyName}`, { size: 11, b: true, gap: 2 });
    text(dateStr, { size: 10, color: C.dim });
  } else if (style === "c") {
    newPage(C.dark);
    ctx.y = PAGE_H - 200;
    ctx.page.drawRectangle({ x: MARGIN, y: ctx.y - 4, width: 44, height: 5, color: C.accent });
    ctx.y -= 40;
    for (const ln of wrap(data.projectName, bold, 38, CONTENT_W)) {
      ctx.page.drawText(ln, { x: MARGIN, y: ctx.y - 38, size: 38, font: bold, color: C.white });
      ctx.y -= 46;
    }
    ctx.y -= 4;
    text(String(data.eventType ?? "Event").replaceAll("_", " "), { size: 13, color: rgb(0.72, 0.68, 0.6), gap: 0 });
    ctx.y = 140;
    ctx.page.drawText(`Prepared by ${data.agencyName}  ·  ${dateStr}`, { x: MARGIN, y: ctx.y, size: 10.5, font, color: rgb(0.72, 0.68, 0.6) });
    ctx.page.drawText("PROJECT RECAP", { x: MARGIN, y: ctx.y + 22, size: 9, font: bold, color: C.accent, characterSpacing: 2 });
  }
  // style "b" has no cover; the memo header opens page 1 below.

  // ---- body ---------------------------------------------------------------
  newPage();
  if (style === "b") {
    ctx.page.drawRectangle({ x: 0, y: PAGE_H - 10, width: PAGE_W, height: 10, color: C.ink });
    ctx.y = PAGE_H - 64;
    text("PROJECT RECAP", { size: 9, b: true, color: C.accent, gap: 6 });
    for (const ln of wrap(data.projectName, bold, 24, CONTENT_W)) {
      ctx.page.drawText(ln, { x: MARGIN, y: ctx.y - 24, size: 24, font: bold, color: C.ink });
      ctx.y -= 29;
    }
    text(`${String(data.eventType ?? "Event").replaceAll("_", " ")}  ·  Prepared by ${data.agencyName}  ·  ${dateStr}`, { size: 9.5, color: C.dim, gap: 4 });
    ctx.y -= 6;
  }

  if (data.summary) {
    section("Summary");
    text(cleanClientProse(data.summary), { size: 10.5, gap: 6 });
  }

  if (data.concepts?.length) {
    section(data.concepts.length > 1 ? "Concepts" : "Concept");
    data.concepts.forEach((c, i) => {
      const title = c.recommended ? `${c.title} - recommended` : c.title;
      text(title, { size: 11, b: true, color: c.recommended ? C.accent : C.ink, gap: 3 });
      text(cleanClientProse(c.body), { size: 10, gap: i === data.concepts.length - 1 ? 6 : 12 });
    });
  }

  if (data.budgetLines?.length) {
    section("Budget");
    const anyQty = data.budgetLines.some((l) => l.qty != null && l.qty !== "");
    const anyUnit = data.budgetLines.some((l) => l.unit_cost != null && l.unit_cost !== "");
    const anyCat = data.budgetLines.some((l) => {
      const cat = String(l.category ?? "").trim().toLowerCase();
      return cat && cat !== String(l.title ?? "").trim().toLowerCase();
    });
    const cols = [
      { label: "Item", w: anyQty || anyUnit ? (anyCat ? 0.4 : 0.56) : (anyCat ? 0.56 : 0.72) },
      ...(anyCat ? [{ label: "Category", w: 0.16 }] : []),
      ...(anyQty ? [{ label: "Qty", w: 0.08, right: true }] : []),
      ...(anyUnit ? [{ label: "Unit cost", w: 0.17, right: true }] : []),
      { label: "Total", w: anyQty || anyUnit ? 0.19 : (anyCat ? 0.28 : 0.28), right: true },
    ];
    const xs = [];
    let acc = MARGIN;
    for (const c of cols) { xs.push({ x: acc, ...c }); acc += c.w * CONTENT_W; }
    const rowH = 18;
    const wrap = (s, f, size, maxW) => {
      const words = String(s ?? "").split(/\s+/).filter(Boolean);
      const out = [];
      let cur = "";
      for (const w of words) {
        const t = cur ? cur + " " + w : w;
        if (f.widthOfTextAtSize(t, size) > maxW && cur) { out.push(cur); cur = w; } else cur = t;
      }
      if (cur) out.push(cur);
      return out.length ? out : [""];
    };
    const drawRow = (cells, { b: isB = false, shade = false, color = C.ink } = {}) => {
      const f = isB ? bold : font;
      const wrapped = cells.map((cell, i) => (xs[i].right ? [String(cell ?? "")] : wrap(cell, f, 9.5, xs[i].w * CONTENT_W - 10)));
      const lineCount = Math.max(...wrapped.map((w) => w.length));
      const h = rowH + (lineCount - 1) * 12;
      ensure(h + 4);
      if (shade) ctx.page.drawRectangle({ x: MARGIN - 4, y: ctx.y - h + 4, width: CONTENT_W + 8, height: h, color: C.rowAlt });
      wrapped.forEach((ls, i) => {
        const col = xs[i];
        ls.forEach((s, li) => {
          const tx = col.right ? col.x + col.w * CONTENT_W - f.widthOfTextAtSize(s, 9.5) - 4 : col.x + 4;
          ctx.page.drawText(s, { x: tx, y: ctx.y - rowH + 8 - li * 12, size: 9.5, font: f, color });
        });
      });
      ctx.y -= h;
    };
    drawRow(cols.map((c) => c.label), { b: true, color: C.dim });
    ctx.page.drawLine({ start: { x: MARGIN - 4, y: ctx.y + 3 }, end: { x: PAGE_W - MARGIN + 4, y: ctx.y + 3 }, thickness: 1, color: C.ink });
    const sums = new Map();
    data.budgetLines.forEach((l, i) => {
      drawRow([l.title, ...(anyCat ? [l.category ?? ""] : []), ...(anyQty ? [l.qty ?? ""] : []), ...(anyUnit ? [l.unit_cost != null ? fmtMoney(l.unit_cost, l.currency) : ""] : []), fmtMoney(l.total, l.currency)], { shade: i % 2 === 1 });
      if (Number.isFinite(Number(l.total)) && l.currency) sums.set(l.currency, (sums.get(l.currency) ?? 0) + Number(l.total));
    });
    ctx.page.drawLine({ start: { x: MARGIN - 4, y: ctx.y + 3 }, end: { x: PAGE_W - MARGIN + 4, y: ctx.y + 3 }, thickness: 1, color: C.ink });
    for (const [cur, sum] of sums) {
      drawRow(["Total", ...Array(cols.length - 2).fill(""), fmtMoney(sum, cur)], { b: true });
    }
    ctx.y -= 6;
    const assumptions = data.budgetLines.map((l) => l.note).filter(Boolean);
    if (assumptions.length) {
      text("Assumptions", { size: 9.5, b: true, color: C.dim, gap: 3 });
      for (const a of assumptions) text(`- ${a}`, { size: 9, color: C.dim, gap: 1, indent: 6 });
      ctx.y -= 4;
    }
  }

  if (data.timeline?.length) {
    section("Run of show");
    data.timeline.forEach((t, i) => {
      ensure(30);
      ctx.page.drawText(String(i + 1).padStart(2, "0"), { x: MARGIN, y: ctx.y - 10, size: 9.5, font: bold, color: C.accent });
      const f = bold;
      ctx.page.drawText(wrap(t.title, f, 10, CONTENT_W - 30)[0] ?? "", { x: MARGIN + 24, y: ctx.y - 10, size: 10, font: f, color: C.ink });
      ctx.y -= 14;
      if (t.detail) text(t.detail, { size: 9, color: C.dim, gap: 8, indent: 24 });
      else ctx.y -= 8;
    });
  }

  if (data.openDecisions?.length) {
    section("Open decisions");
    for (const d of data.openDecisions) {
      const item = typeof d === "string" ? { title: d, context: "" } : d;
      text(`- ${item.title}`, { size: 10, gap: item.context ? 1 : 3, indent: 4 });
      if (item.context) text(cleanClientProse(item.context), { size: 9, color: C.dim, gap: 4, indent: 14 });
    }
    ctx.y -= 4;
  }

  if (data.nextSteps?.length) {
    section("Next steps");
    data.nextSteps.forEach((s) => {
      ensure(24);
      ctx.page.drawRectangle({ x: MARGIN, y: ctx.y - 13, width: 15, height: 15, borderColor: C.accent, borderWidth: 1 });
      text(s, { size: 10, gap: 7, indent: 24 });
    });
  }

  // footers + page numbers on content pages
  const skipFooter = style === "b" ? 0 : 1; // cover pages carry no footer
  pdf.getPages().forEach((p, i) => {
    if (i < skipFooter) return;
    p.drawLine({ start: { x: MARGIN, y: 44 }, end: { x: PAGE_W - MARGIN, y: 44 }, thickness: 0.5, color: C.hairline });
    p.drawText(`${data.agencyName}  ·  ${data.projectName}`, { x: MARGIN, y: 32, size: 8, font, color: C.faint });
    const pg = `Page ${i + 1} of ${pdf.getPageCount()}`;
    p.drawText(pg, { x: PAGE_W - MARGIN - font.widthOfTextAtSize(pg, 8), y: 32, size: 8, font, color: C.faint });
  });

  return Buffer.from(await pdf.save());
}
