// Portable agent bundle: one SKILL.md folder per agent plus manifest.json, as a store-only zip.
const enc = new TextEncoder();
let TABLE;
function crc32(buf) {
  if (!TABLE) { TABLE = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TABLE[n] = c >>> 0; } }
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function slugify(s) {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "agent";
}

export function skillMd(a) {
  const desc = String(a.description ?? "").replace(/\s+/g, " ").slice(0, 200);
  return `---\nname: ${String(a.name).replace(/\n/g, " ")}\ndescription: ${desc}\ndepartment: ${a.department}\n---\n${a.instructions}\n`;
}

export function buildBundleFiles(agents, { teamName } = {}) {
  const used = new Set();
  const entries = [];
  const files = [];
  for (const a of agents) {
    let slug = slugify(a.name), n = 2;
    while (used.has(slug)) slug = `${slugify(a.name)}-${n++}`;
    used.add(slug);
    const first = String(a.instructions ?? "").split("\n").find((l) => l.trim() && !l.startsWith("#")) ?? "";
    files.push({ path: `${slug}/SKILL.md`, text: skillMd({ ...a, description: first }) });
    entries.push({ name: a.name, department: a.department, path: `${slug}/SKILL.md` });
  }
  const manifest = { format: "cuedelta-agent-bundle", version: 1, team: teamName ?? null, agents: entries };
  files.unshift({ path: "manifest.json", text: JSON.stringify(manifest, null, 2) + "\n" });
  return files;
}

export function zipStore(files) {
  const chunks = [], central = [];
  let offset = 0;
  const u16 = (v) => [v & 255, (v >> 8) & 255];
  const u32 = (v) => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  for (const f of files) {
    const name = enc.encode(f.path), data = enc.encode(f.text), crc = crc32(data);
    const head = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
    chunks.push(head, name, data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
    offset += head.length + name.length + data.length;
  }
  const csize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(csize), ...u32(offset), 0, 0]);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0; for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}
