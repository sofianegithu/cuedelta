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
