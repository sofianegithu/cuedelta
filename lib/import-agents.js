// Agent import: dry-run planning from other tools' agent/skill folders.
// Secrets are never read: blocked paths are skipped before any file is opened,
// and text that looks like a credential is redacted from what is kept.

const BLOCKED = /(^|\/)(\.env[^/]*|[^/]*secret[^/]*|[^/]*credential[^/]*|[^/]*token[^/]*|[^/]*password[^/]*|id_(rsa|ed25519|ecdsa)[^/]*|[^/]*\.(pem|key|p12|pfx|sqlite|sqlite3|db|keystore)|auth\.json|\.npmrc|\.netrc|\.git|node_modules|\.ssh|\.aws|\.gnupg)(\/|$)/i;

export const isBlockedPath = (p) => BLOCKED.test(String(p ?? "").replace(/\\/g, "/"));

export function isCandidatePath(p) {
  const s = String(p ?? "").replace(/\\/g, "/");
  if (isBlockedPath(s)) return false;
  const base = s.split("/").pop() ?? "";
  if (/^(skill|agents|claude|gemini)\.md$/i.test(base)) return true;
  if (/\.agent\.md$/i.test(base) || /^\.cursorrules$/i.test(base)) return true;
  if (/(^|\/)\.cursor\/rules\/[^/]+\.mdc?$/i.test(s)) return true;
  if (/(^|\/)(\.claude|\.codex|\.openclaw|\.hermes|openclaw|hermes)\/(agents|skills|prompts)\/.+\.(md|ya?ml|json)$/i.test(s)) return true;
  if (/(^|\/)agents\/[^/]+\.(md|ya?ml|json)$/i.test(s)) return true;
  return false;
}

export function detectSource(p) {
  const s = String(p ?? "").toLowerCase();
  if (s.includes(".cursor") || s.endsWith(".cursorrules")) return "Cursor";
  if (s.includes(".claude") || /(^|\/)claude\.md$/.test(s)) return "Claude Code";
  if (s.includes(".codex")) return "Codex CLI";
  if (s.includes("openclaw")) return "OpenClaw";
  if (s.includes("hermes")) return "Hermes";
  if (/(^|\/)skill\.md$/.test(s)) return "Skill";
  if (/(^|\/)agents\.md$/.test(s)) return "AGENTS.md";
  return "Agent file";
}

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/g,
  /\b([A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD)[A-Z0-9_]*)\s*[:=]\s*["']?[^\s"']{6,}["']?/g,
];

/** Returns {text, count}: credential-looking strings replaced with [removed]. */
export function redactSecrets(text) {
  let count = 0;
  let out = String(text ?? "");
  for (const re of SECRET_PATTERNS) out = out.replace(re, (m, g1) => { count++; return g1 ? `${g1}=[removed]` : "[removed]"; });
  return { text: out, count };
}

function frontmatter(text) {
  const m = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(line.trim());
    if (kv) meta[kv[1].toLowerCase()] = kv[2].replace(/^["']|["']$/g, "").trim();
  }
  return { meta, body: text.slice(m[0].length) };
}

function parseJsonish(path, text) {
  if (!/\.json$/i.test(path)) return null;
  try {
    const j = JSON.parse(text);
    const o = Array.isArray(j) ? j[0] : j;
    if (!o || typeof o !== "object") return null;
    return { name: o.name ?? o.title, body: o.instructions ?? o.prompt ?? o.system ?? o.description ?? "" };
  } catch { return null; }
}

export function guessDepartment(text) {
  const s = String(text ?? "").toLowerCase();
  if (/budget|cost|quote|invoice|vendor|procure|margin/.test(s)) return "budget";
  if (/run.?of.?show|schedule|timeline|logistic|cue sheet|production plan/.test(s)) return "runofshow";
  if (/client|email|newsletter|reply|communicat|proposal/.test(s)) return "clientcomms";
  if (/creative|concept|design|theme|brand|copy|story/.test(s)) return "creative";
  return "custom";
}

const cap = (s, n) => String(s ?? "").trim().slice(0, n);

/** files: [{path, text}]. Returns a dry-run plan; nothing is created here. */
export function planImport(files) {
  const agents = [];
  const skipped = [];
  const seen = new Set();
  for (const f of files ?? []) {
    const path = String(f.path ?? "").replace(/\\/g, "/");
    if (isBlockedPath(path)) { skipped.push({ path, reason: "Skipped: looks like a secrets or credentials file. Not opened." }); continue; }
    if (!isCandidatePath(path)) { skipped.push({ path, reason: "Not an agent or skill file." }); continue; }
    const raw = String(f.text ?? "");
    if (!raw.trim()) { skipped.push({ path, reason: "Empty file." }); continue; }
    const j = parseJsonish(path, raw);
    const { meta, body } = j ? { meta: { name: j.name }, body: String(j.body ?? "") } : frontmatter(raw);
    const heading = /^#\s+(.+)$/m.exec(body)?.[1];
    const dir = path.split("/").slice(-2, -1)[0];
    const baseName = (path.split("/").pop() ?? "").replace(/\.(md|mdc|ya?ml|json)$/i, "");
    const generic = /^(skill|agents|claude|gemini|\.cursorrules)$/i.test(baseName);
    const name = cap(meta.name || heading || (generic ? dir : baseName) || "Imported agent", 80).replace(/[-_]+/g, " ");
    const red = redactSecrets(`${meta.description ? meta.description + "\n\n" : ""}${body}`);
    const instructions = cap(red.text, 4000);
    if (instructions.length < 20) { skipped.push({ path, reason: "Too short to be an agent." }); continue; }
    const key = `${name.toLowerCase()}|${instructions.slice(0, 80)}`;
    if (seen.has(key)) { skipped.push({ path, reason: "Duplicate of another file in this import." }); continue; }
    seen.add(key);
    const warnings = [];
    if (red.count) warnings.push(`${red.count} credential-like value${red.count > 1 ? "s" : ""} removed.`);
    if (raw.length > 4000 + 200) warnings.push("Long file, trimmed to 4,000 characters.");
    if (/allowed-?tools|tools\s*:|mcp|shell|bash\(/i.test(raw)) warnings.push("Tool permissions are not imported. Connect tools in Cuedelta instead.");
    agents.push({ name, department: (/^(creative|budget|runofshow|clientcomms|boss|custom)$/.test(meta.department ?? "") ? meta.department : guessDepartment(`${name} ${meta.description ?? ""} ${body.slice(0, 600)}`)), instructions, source: detectSource(path), path, warnings });
  }
  return { agents, skipped };
}
