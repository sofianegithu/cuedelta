import JSZip from "jszip";

/** Text pulled from an uploaded file so agents can read it. Returns null when nothing readable was found. */

const decodeXml = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

export async function docxText(bytes: Uint8Array): Promise<string | null> {
  try {
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file("word/document.xml")?.async("string");
    if (!xml) return null;
    const text = decodeXml(
      xml.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n").replace(/<[^>]+>/g, "")
    ).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    return text.length > 10 ? text : null;
  } catch { return null; }
}

async function inflate(data: Uint8Array): Promise<Uint8Array | null> {
  try {
    const ds = new DecompressionStream("deflate");
    const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(ds));
    return new Uint8Array(await out.arrayBuffer());
  } catch { return null; }
}

function pdfStringToText(s: string): string {
  return s.replace(/\\([nrtbf()\\])/g, (_m, c: string) => ({ n: "\n", r: "", t: "\t", b: "", f: "", "(": "(", ")": ")", "\\": "\\" } as Record<string, string>)[c] ?? c)
    .replace(/\\([0-7]{1,3})/g, (_m, o: string) => String.fromCharCode(parseInt(o, 8)));
}

/** Simple PDFs only: plain text operators in (Flate) streams. Scanned or font-encoded PDFs return null. */
export async function pdfText(bytes: Uint8Array): Promise<string | null> {
  try {
    const raw = Buffer.from(bytes).toString("latin1");
    const parts: string[] = [];
    const re = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let m: RegExpExecArray | null;
    let n = 0;
    while ((m = re.exec(raw)) && n++ < 400) {
      const chunk = Uint8Array.from(Buffer.from(m[1], "latin1"));
      const dec = (await inflate(chunk)) ?? chunk;
      const content = Buffer.from(dec).toString("latin1");
      if (!/BT[\s\S]*?ET/.test(content)) continue;
      for (const bt of content.match(/BT[\s\S]*?ET/g) ?? []) {
        for (const op of bt.match(/\((?:\\.|[^\\()])*\)\s*Tj|<[0-9A-Fa-f\s]+>\s*Tj|\[(?:[^\]]*)\]\s*TJ|T\*|ET/g) ?? []) {
          if (op === "T*" || op === "ET") { parts.push("\n"); continue; }
          const strs = op.match(/\((?:\\.|[^\\()])*\)|<[0-9A-Fa-f\s]+>/g) ?? [];
          for (const str of strs) {
            if (str.startsWith("(")) parts.push(pdfStringToText(str.slice(1, -1)));
            else { const hex = str.slice(1, -1).replace(/\s/g, ""); for (let i = 0; i + 1 < hex.length; i += 2) parts.push(String.fromCharCode(parseInt(hex.slice(i, i + 2), 16))); }
          }
        }
      }
    }
    const text = parts.join("").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim();
    // Garbled output (font-encoded text) is worse than no output.
    const letters = (text.match(/[A-Za-z\u0600-\u06FF]/g) ?? []).length;
    return text.length > 20 && letters / text.length > 0.5 ? text : null;
  } catch { return null; }
}
