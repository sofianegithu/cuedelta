// MCP server presets: templates only. No tokens are stored or requested here.
export const MCP_PRESETS = [
  { id: "filesystem", name: "Local files", transport: "stdio", command: "npx -y @modelcontextprotocol/server-filesystem /path/to/event-files", about: "Let an agent read a folder of venue plans, riders and contracts on your own server.", auth: "None. Limit the folder path." },
  { id: "http-server", name: "Remote MCP server (HTTP)", transport: "http", url: "https://your-server.example.com/mcp", about: "Any hosted MCP server that speaks streamable HTTP.", auth: "Bearer token set on your server, not in Cuedelta." },
  { id: "calendar", name: "Calendar", transport: "http", url: "https://your-calendar-bridge.example.com/mcp", about: "Check availability and hold dates through a calendar bridge you run.", auth: "Set on the bridge." },
  { id: "sheets", name: "Spreadsheets", transport: "http", url: "https://your-sheets-bridge.example.com/mcp", about: "Read a rooming list or guest list kept in a spreadsheet.", auth: "Set on the bridge." },
];

export function presetConfig(p) {
  const server = p.transport === "stdio" ? { command: p.command.split(" ")[0], args: p.command.split(" ").slice(1) } : { url: p.url };
  return JSON.stringify({ mcpServers: { [p.id]: server } }, null, 2);
}

/** A server URL must be https, or http on a private host. No credentials in the URL. */
export function validateMcpUrl(raw) {
  let u;
  try { u = new URL(String(raw ?? "").trim()); } catch { return { ok: false, error: "Not a valid URL" }; }
  if (u.username || u.password || u.search || u.hash) return { ok: false, error: "No credentials, query or fragment in the URL" };
  const host = u.hostname.toLowerCase();
  const priv = host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || /^(127|10)\./.test(host) || /^192\.168\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && priv)) return { ok: false, error: "Must be https, or http on a private address" };
  return { ok: true };
}
