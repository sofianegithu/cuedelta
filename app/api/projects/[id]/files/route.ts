import { NextResponse } from "next/server";
import { pdfText, docxText } from "@/lib/extract-text";
import { getSessionContext } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 60;

const BUCKET = "project-files";
const MAX_BYTES = 4 * 1024 * 1024; // 4 MB per file
const ALLOWED: Record<string, string> = {
  "text/plain": "txt",
  "text/markdown": "md",
  "text/csv": "csv",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "image/png": "png",
  "image/jpeg": "jpg",
};
const TEXTUAL = new Set(["text/plain", "text/markdown", "text/csv"]);
const PER_PROJECT_CAP = 20;

/** Upload a document to the project room. Files stay private to the workspace. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const name = String(body.name ?? "").trim().slice(0, 200);
  const mime = String(body.mime ?? "").toLowerCase();
  const dataB64 = String(body.data ?? "");
  if (!name) return NextResponse.json({ error: "File name is missing" }, { status: 400 });
  if (!ALLOWED[mime]) {
    return NextResponse.json({ error: "That file type is not supported. Use PDF, Word, text, CSV, PNG or JPG." }, { status: 400 });
  }
  if (!dataB64) return NextResponse.json({ error: "File is empty" }, { status: 400 });

  let bytes: Buffer;
  try {
    bytes = Buffer.from(dataB64, "base64");
  } catch {
    return NextResponse.json({ error: "Could not read the file" }, { status: 400 });
  }
  if (bytes.length === 0) return NextResponse.json({ error: "File is empty" }, { status: 400 });
  if (bytes.length > MAX_BYTES) {
    return NextResponse.json({ error: "Files are limited to 4 MB for now." }, { status: 400 });
  }

  const admin = getAdminSupabase();
  // membership: managers are in every project of their agency; others must be in the project
  const [{ data: proj }, { data: pm }, { count: fileCount }] = await Promise.all([
    admin.from("projects").select("id, agency_id").eq("id", projectId).maybeSingle(),
    admin.from("project_members").select("department").eq("project_id", projectId).eq("member_id", member.id).maybeSingle(),
    admin.from("events").select("id", { count: "exact", head: true }).eq("project_id", projectId).eq("kind", "message").contains("blocks", [{ type: "file" }]),
  ]);
  if (!proj || proj.agency_id !== member.agency_id) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  if (!pm && member.role !== "manager") return NextResponse.json({ error: "You are not in this project" }, { status: 403 });
  if ((fileCount ?? 0) >= PER_PROJECT_CAP) {
    return NextResponse.json({ error: `This project already has ${PER_PROJECT_CAP} files. Ask a manager to remove some first.` }, { status: 400 });
  }

  const safeName = name.replace(/[^\w. -]+/g, "_");
  const path = `${member.agency_id}/${projectId}/${crypto.randomUUID()}-${safeName}`;
  const { error: upErr } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (upErr) return NextResponse.json({ error: "Upload failed: " + upErr.message }, { status: 500 });

  // Text-like files get an excerpt in the event body so agents can read them.
  let excerpt = "";
  if (TEXTUAL.has(mime)) {
    excerpt = bytes.toString("utf8").replace(/\s+/g, " ").trim().slice(0, 3000);
  } else if (mime === "application/pdf" || mime.endsWith("wordprocessingml.document")) {
    const t = mime === "application/pdf" ? await pdfText(new Uint8Array(bytes)) : await docxText(new Uint8Array(bytes));
    if (t) excerpt = t.replace(/\s+/g, " ").trim().slice(0, 6000);
  }
  const sizeKb = Math.max(1, Math.round(bytes.length / 1024));
  const bodyText = excerpt
    ? `Uploaded ${name} (${sizeKb} KB). Contents:\n${excerpt}`
    : `Uploaded ${name} (${sizeKb} KB). The crew cannot read this ${mime.startsWith("image/") ? "image" : "file"} yet (${mime.startsWith("image/") ? "images are not read" : "no readable text found, it may be scanned"}). Paste the key points into the chat, or upload a text, Word or text-based PDF version.`;

  const { data: event, error: eErr } = await admin
    .from("events")
    .insert({
      agency_id: member.agency_id,
      project_id: projectId,
      kind: "message",
      author_member: member.id,
      department: pm?.department ?? null,
      body: bodyText,
      blocks: [{ type: "file", name, size: bytes.length, mime, path }],
    })
    .select("id")
    .single();
  if (eErr || !event) {
    await admin.storage.from(BUCKET).remove([path]);
    return NextResponse.json({ error: eErr?.message ?? "could not record the file" }, { status: 500 });
  }
  // Uploads never wake agents on their own: no credits move until the team
  // asks an agent to work with the file (which follows the normal approval flow).
  return NextResponse.json({ ok: true, eventId: event.id, name, size: bytes.length });
}

/** Download a file through a short-lived signed URL. Workspace members only. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id: projectId } = await params;
  const { user, member } = await getSessionContext();
  if (!user || !member) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const path = new URL(req.url).searchParams.get("path") ?? "";
  // paths are scoped to this agency and project, so a guess outside the prefix fails
  if (!path.startsWith(`${member.agency_id}/${projectId}/`)) {
    return NextResponse.json({ error: "File not found" }, { status: 404 });
  }
  const admin = getAdminSupabase();
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, 60);
  if (error || !data?.signedUrl) return NextResponse.json({ error: "File not found" }, { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
