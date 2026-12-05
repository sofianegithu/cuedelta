import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as XLSX from "xlsx";

export const runtime = "nodejs";

function safeName(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "project";
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { supabase, user, member } = await getSessionContext();
  if (!user || !member) return Response.json({ error: "Not signed in" }, { status: 401 });

  // Exports are a paid-plan feature (pricing page: Studio and up).
  const { data: agencyRow } = await getAdminSupabase().from("agencies").select("plan").eq("id", member.agency_id).single();
  if (((agencyRow?.plan as string | undefined) ?? "pilot") === "pilot") {
    return Response.json({ error: "Exports are part of Studio. Upgrade to download recaps and budgets." }, { status: 403 });
  }

  const type = new URL(req.url).searchParams.get("type") ?? "recap";
  const { data: project } = await supabase.from("projects").select("id, name, event_type, created_at").eq("id", projectId).single();
  if (!project) return Response.json({ error: "Project not found" }, { status: 404 });
  const { data: memory } = await supabase
    .from("memory_items")
    .select("type, title, content, updated_at")
    .eq("project_id", projectId)
    .order("type")
    .order("title");

  const items = memory ?? [];
  const fileBase = `${safeName(project.name)}-${type}`;

  if (type === "budget") {
    const lines = items.filter((m) => m.type === "budget_line");
    const titleTotal = (t: string): { total: number; currency: string } | null => {
      const m = /\(total\s+([0-9][0-9,.]*)\s*([A-Z]{3})\)/i.exec(t);
      return m ? { total: Number(m[1].replace(/[,\s]/g, "")), currency: m[2].toUpperCase() } : null;
    };
    const rows = lines.map((m) => {
      const c = (m.content ?? {}) as Record<string, unknown>;
      const fb = titleTotal(m.title);
      const total = c.total != null && Number.isFinite(Number(c.total)) ? Number(c.total) : fb?.total ?? "";
      const currency = String(c.currency ?? fb?.currency ?? "");
      return {
        Item: m.title.replace(/\s*\(total[^)]*\)\s*$/i, ""),
        Category: String(c.category ?? ""),
        Qty: c.qty != null ? Number(c.qty) : "",
        "Unit cost": c.unit_cost != null ? Number(c.unit_cost) : "",
        Total: total,
        Currency: currency,
        "Updated": new Date(m.updated_at).toLocaleDateString("en-GB"),
      };
    });
    const sumByCurrency = new Map<string, number>();
    for (const r of rows) {
      if (typeof r.Total === "number" && r.Currency) {
        sumByCurrency.set(r.Currency, (sumByCurrency.get(r.Currency) ?? 0) + r.Total);
      }
    }
    for (const [cur, sum] of sumByCurrency) {
      rows.push({ Item: `TOTAL (${cur})`, Category: "", Qty: "", "Unit cost": "", Total: Math.round(sum * 100) / 100, Currency: cur, Updated: "" } as never);
    }
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ Item: "No budget lines yet" }]);
    ws["!cols"] = [{ wch: 28 }, { wch: 16 }, { wch: 6 }, { wch: 14 }, { wch: 14 }, { wch: 10 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Budget");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileBase}.xlsx"`,
      },
    });
  }

  if (type === "runofshow") {
    const entries = items.filter((m) => m.type === "timeline");
    const ws = XLSX.utils.json_to_sheet(
      entries.length
        ? entries.map((m) => ({ Entry: m.title, Details: JSON.stringify(m.content), Updated: new Date(m.updated_at).toLocaleDateString("en-GB") }))
        : [{ Entry: "No timeline entries yet" }]
    );
    ws["!cols"] = [{ wch: 32 }, { wch: 80 }, { wch: 12 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Run of show");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${fileBase}.xlsx"`,
      },
    });
  }

  // recap PDF
  const { data: cards } = await supabase
    .from("cards")
    .select("kind, title, status, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(30);

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.13, 0.13, 0.15);
  const dim = rgb(0.45, 0.45, 0.5);

  let page = pdf.addPage([595, 842]);
  let y = 800;
  const write = (text: string, opts: { size?: number; b?: boolean; gap?: number; color?: typeof ink } = {}) => {
    const size = opts.size ?? 10;
    const f = opts.b ? bold : font;
    const maxW = 495;
    const words = text.split(/\s+/);
    let line = "";
    const lines: string[] = [];
    for (const w of words) {
      const t = line ? line + " " + w : w;
      if (f.widthOfTextAtSize(t, size) > maxW && line) {
        lines.push(line);
        line = w;
      } else line = t;
    }
    if (line) lines.push(line);
    for (const ln of lines) {
      if (y < 60) {
        page = pdf.addPage([595, 842]);
        y = 800;
      }
      page.drawText(ln, { x: 50, y, size, font: f, color: opts.color ?? ink });
      y -= size + 3;
    }
    y -= opts.gap ?? 4;
  };

  write("Cuedelta - Project recap", { size: 20, b: true, gap: 2 });
  write(`${project.name} - ${project.event_type ?? "event"} - exported ${new Date().toLocaleDateString("en-GB")}`, { size: 10, color: dim, gap: 14 });

  const brief = items.find((m) => m.type === "brief");
  if (brief) {
    write("Client brief", { size: 13, b: true, gap: 4 });
    const c = brief.content as Record<string, unknown>;
    write(String(c.text ?? JSON.stringify(c)), { size: 10, gap: 12 });
  }

  const byType = (t: string) => items.filter((m) => m.type === t);
  for (const [t, label] of [["budget_line", "Budget"], ["vendor", "Vendors"], ["timeline", "Run of show"], ["feedback", "Client feedback"], ["note", "Notes"]] as const) {
    const rows = byType(t);
    if (!rows.length) continue;
    write(label, { size: 13, b: true, gap: 4 });
    for (const m of rows) {
      const c = m.content as Record<string, unknown>;
      const detail = [c.category, c.total && `total ${c.total} ${c.currency ?? ""}`, c.text].filter(Boolean).join(" - ");
      write(`- ${m.title}${detail ? ` (${detail})` : ""}`, { size: 10 });
    }
    y -= 8;
  }

  if ((cards ?? []).length) {
    write("Cards", { size: 13, b: true, gap: 4 });
    for (const c of cards ?? []) {
      write(`- [${c.status}] ${c.kind}: ${c.title}`, { size: 10 });
    }
  }

  const bytes = await pdf.save();
  return new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename="${fileBase}.pdf"`,
    },
  });
}
