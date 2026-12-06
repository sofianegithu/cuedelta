// Strip internal noise (memory ids, tooling references, first-person agent
// narration) from agent text before it reaches client-facing surfaces.
export function stripInternalNoise(text) {
  return String(text ?? "")
    .replace(/\(id:[0-9a-f-]{36}\)/gi, "")
    .replace(/\bmem:[0-9a-f-]{8,}\b/gi, "")
    .replace(/\*\*/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Client-facing prose cleanup:
 * - drops tooling/meta sentences ("I used memory items ...", "I've stored ...")
 * - rewrites first-person agent narration to neutral prose
 *   ("I propose the X" -> "The X", "I recommend ..." -> "Recommendation: ...")
 */
export function cleanClientProse(text) {
  let s = stripInternalNoise(text);
  // tooling sentences, quoted form first ("... items 'A' and 'b.txt'.")
  s = s.replace(/\s*I used memory items?\s+.*?'\.(?=\s|$)/gi, " ");
  s = s.replace(/\s*I used memory items?\s+[^.'"]*\.\s?/gi, " ");
  // sentence-level drops
  const parts = s.split(/(?<=[.!?])\s+/).filter((p) => !/\bI used\b|\bI've stored\b|\bmemory items?\b|\bmem:[0-9a-f]{8}|none of this is a quote/i.test(p));
  s = parts.join(" ");
  // citation refs [1][2], internal @department handoffs, and trailing "Next:" notes
  s = s.replace(/\[\d+\]/g, "");
  s = s.replace(/\s*@[a-z]+\s*[-—]\s*can you.*$/i, "");
  s = s.replace(/\s*Next:\s.*$/i, "");
  // first-person narration -> client-facing prose
  s = s
    .replace(/(^|(?<=[.!?]\s))I propose the /g, "$1The ")
    .replace(/(^|(?<=[.!?]\s))I propose a /g, "$1A ")
    .replace(/(^|(?<=[.!?]\s))I propose /g, "$1Proposal: ")
    .replace(/(^|(?<=[.!?]\s))I recommend /g, "$1Recommendation: ")
    .replace(/(^|(?<=[.!?]\s))I suggest /g, "$1Suggestion: ")
    .replace(/\bNext step is to /g, "Next step: ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return s;
}

/** Internal-team chatter sentences that must never reach a client surface. */
const INTERNAL_RE = /@(creative|budget|runofshow|clientcomms|boss)\b|\bClient Comms\b|\bBudget department\b|\bCreative Director\b|\bRun-of-Show department\b|\bunblock\b|\bclient pack\b|\bthe client update\b|\bfolded into\b|\bthe team room\b|\bthis project covers\b|\bI can hire\b/i;

/** True when a body reads as internal chatter rather than client-facing content. */
export function isInternalChatter(text) {
  return INTERNAL_RE.test(String(text ?? ""));
}

/**
 * Client-facing excerpt: cleaned prose capped at ~maxChars, cut at a sentence
 * boundary, with a single ellipsis when content was left out.
 */
export function clientExcerpt(text, maxChars = 420) {
  const s = cleanClientProse(text);
  const sentences = s.split(/(?<=[.!?])\s+/).filter((p) => p.trim() && !INTERNAL_RE.test(p));
  let out = "";
  let truncated = sentences.length === 0 && s.length > 0;
  for (const sent of sentences) {
    if (!out) {
      if (sent.length > maxChars) { out = sent.slice(0, maxChars).replace(/\s+\S*$/, ""); truncated = true; break; }
      out = sent;
      continue;
    }
    if ((out + " " + sent).length > maxChars) { truncated = true; break; }
    out += " " + sent;
  }
  if (sentences.length && sentences.join(" ").length > out.length) truncated = true;
  out = out.replace(/[,;:\s]+$/g, "");
  if (truncated && !/[.!?…]$/.test(out)) out += ".";
  if (truncated) out = out.replace(/[.!?]$/, "") + "…";
  return out;
}

/** Pull a display title from a body: first quoted phrase, else fallback. */
export function extractTitle(body, fallback) {
  const m = /[‘'“"]([^'‘’"“”]{3,60})['’"”]/.exec(String(body ?? ""));
  return m ? m[1] : fallback;
}

/** Dedupe near-identical texts (same normalized opening words), keeping the first. */
export function dedupeSimilar(texts) {
  const seen = [];
  const out = [];
  for (const t of texts) {
    const norm = String(t).toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).filter(Boolean).slice(0, 25).join(" ");
    if (!norm) continue;
    const normWords = new Set(norm.split(" "));
    const dup = seen.some((p) => {
      const pw = new Set(p.split(" "));
      const inter = [...normWords].filter((w) => pw.has(w)).length;
      const union = new Set([...normWords, ...pw]).size;
      return norm === p || (union > 0 && inter / union > 0.55);
    });
    if (!dup) {
      seen.push(norm);
      out.push(t);
    }
  }
  return out;
}

/** Excerpt that starts at the concept's own description: skips any intro sentence
 *  before the concept's title and strips numbering, quotes and the dash after the title. */
export function conceptExcerpt(text, maxChars = 420) {
  const s = cleanClientProse(text);
  const m = /(?:^|\s)(?:\d+[.)]\s*)?[‘'“"]([^'‘’"“”]{3,60})['’"”]\s*[—–:-]+\s*/.exec(s);
  if (!m) return clientExcerpt(s, maxChars);
  const rest = s.slice(m.index + m[0].length);
  const out = clientExcerpt(rest, maxChars);
  return out ? out.charAt(0).toUpperCase() + out.slice(1) : clientExcerpt(s, maxChars);
}

/** The agreed concept, read from the memory note the creative agent saved for it
 *  ("Creative direction: X" / "Concept direction: X"), earliest first. Returns one
 *  {title, body} or null, so client pages show a single concept, not the latest chat. */
export function primaryConcept(items, maxChars = 420) {
  const notes = (items ?? [])
    .filter((m) => m.type === "note" && /^\s*(creative direction|concept direction|creative concept(?: spine)?|concept)\s*:/i.test(String(m.title ?? "")))
    .sort((a, b) => String(a.updated_at ?? "").localeCompare(String(b.updated_at ?? "")));
  const n = notes[0];
  if (!n) return null;
  const c = n.content ?? {};
  const title = String(n.title).replace(/^\s*[^:]+:\s*/, "").replace(/^[“"']+|[”"']+$/g, "").trim();
  const skip = new Set(["status", "effort", "date", "venue_type", "guest_count", "trigger", "fallback", "lost_moment", "theme"]);
  const joined = Object.entries(c).filter(([k, v]) => typeof v === "string" && !skip.has(k)).map(([, v]) => String(v).replace(/[.\s]+$/, "")).join(". ");
  const raw = String(c.text ?? (c.concept || joined)).trim();
  const esc = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const body = clientExcerpt(cleanClientProse(raw).replace(new RegExp(`^${esc}\\s*[—–:-]\\s*`, "i"), ""), maxChars);
  if (!title || !body) return null;
  return { title, body };
}

/** Timeline memory items, newest version only: v1/v2/v3 drafts of the same run of show
 *  collapse into the latest one. Items naming a different day or city stay separate. */
/** @template {{type?: string, title?: string, updated_at?: string}} T @param {T[]} items @returns {T[]} */
export function latestTimelines(items) {
  const rows = (items ?? []).filter((m) => m.type === "timeline");
  const keyOf = (t) => {
    const s = String(t ?? "").toLowerCase();
    const scope = /\b(day\s*\d+|city\s*\d+|dubai|riyadh|cairo|istanbul|setup|load[- ]?in|rehearsal)\b/.exec(s)?.[1] ?? "";
    return /run[- ]of[- ]show|timeline|event flow|schedule|programme|program/.test(s) ? `show|${scope}` : s.replace(/\bv\d+\b/g, "").trim();
  };
  const newest = new Map();
  for (const m of rows) {
    const k = keyOf(m.title);
    const cur = newest.get(k);
    if (!cur || String(m.updated_at ?? "") >= String(cur.updated_at ?? "")) newest.set(k, m);
  }
  return rows.filter((m) => newest.get(keyOf(m.title)) === m);
}

/** Key facts read from the brief text, only what is clearly stated: date, place, guests.
 *  Returns short display strings; missing facts are left out. */
export function briefFacts(text) {
  const t = String(text ?? "");
  const MONTH = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*";
  const date = new RegExp(`\\b(\\d{1,2}(?:\\s*[-–]\\s*\\d{1,2})?\\s+${MONTH}\\.?\\s+20\\d{2})\\b`).exec(t)?.[1]?.replace(/\s+/g, " ") ?? "";
  const guestsM = /\b(\d[\d,]*)\s*(?:\+\s*)?(?:live\s+|invited\s+)?(guests|delegates|pax|attendees|people|visitors)\b/i.exec(t);
  const guests = guestsM ? `${guestsM[1]} ${guestsM[2].toLowerCase() === "pax" ? "guests" : guestsM[2].toLowerCase()}` : "";
  const placeM = /\b(?:in|at)\s+((?:[A-Z][\w'’&.-]*)(?:\s+(?:[A-Z][\w'’&.-]*|of|de|the|al)){0,3})/.exec(t);
  const place = placeM ? placeM[1].replace(/\s+(of|de|the|al)$/i, "") : "";
  return { date, place, guests };
}

/** A short, client-safe summary built from structured facts, never the raw brief text. */
export function clientSummary(name, eventType, facts, concept) {
  const kind = String(eventType ?? "event").replaceAll("_", " ");
  const bits = [];
  if (facts?.guests) bits.push(`for ${facts.guests}`);
  if (facts?.place) bits.push(`in ${facts.place}`);
  if (facts?.date) bits.push(`on ${facts.date}`);
  let out = `Proposal for ${name}, a ${kind}${bits.length ? " " + bits.join(" ") : ""}.`;
  if (concept?.title) out += ` Recommended concept: ${concept.title}.`;
  out += " Budget, run of show and vendor shortlist follow.";
  return out;
}
