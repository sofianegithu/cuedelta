// Living Show Bible: pure logic. Cues are {t:"18:30", title, owner, was?}. No model calls.

export const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t ?? "").trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
export const fmt = (n) => { const x = ((n % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`; };

export function ownerOf(title) {
  const s = String(title ?? "").toLowerCase();
  if (/cater|dinner|drinks|food|f&b|bar\b|canap/.test(s)) return "Catering";
  if (/\bav\b|sound|led|light|projection|stage|rig|mic|screen/.test(s)) return "AV";
  if (/security|barrier|licen[cs]e|curfew/.test(s)) return "Security";
  if (/doors|venue|access|load-?in|clean/.test(s)) return "Venue";
  if (/host|speaker|keynote|dj|performer|artist|band|mc\b|talent/.test(s)) return "Talent";
  return "Production";
}

/** Pull "HH:MM title" lines out of timeline memory items (free-form content). */
export function cuesFromTimeline(items) {
  const found = [];
  const walk = (v) => {
    if (typeof v === "string") {
      for (const line of v.split(/\n|;|\|/)) {
        const m = /(?:^|\s|\()([01]?\d|2[0-3]):([0-5]\d)\s*(?:h|hrs)?\s*[-–—:)]*\s*([^\n]{3,90})/.exec(line);
        if (m) found.push({ t: fmt(Number(m[1]) * 60 + Number(m[2])), title: m[3].replace(/[.;,\s]+$/, "").trim() });
      }
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  for (const m of items ?? []) { if (m.type === "timeline") { walk(m.content); walk(m.title); } }
  const seen = new Set();
  return found.filter((c) => { const k = `${c.t}|${c.title.toLowerCase()}`; if (seen.has(k)) return false; seen.add(k); return true; })
    .map((c) => ({ ...c, owner: ownerOf(c.title) })).sort((a, b) => toMin(a.t) - toMin(b.t));
}

/** Clashes: two cues at the same time, or a back-of-house cue (sound check, rehearsal, load-in)
 *  that runs after doors open. */
export function findClashes(cues) {
  const out = [];
  const sorted = [...cues].map((c, i) => ({ ...c, i })).sort((a, b) => toMin(a.t) - toMin(b.t));
  const doors = sorted.find((c) => /doors/i.test(c.title));
  for (let k = 0; k < sorted.length; k++) {
    const c = sorted[k], n = sorted[k + 1];
    if (n && toMin(n.t) - toMin(c.t) < 10 && c.owner === n.owner && toMin(n.t) !== toMin(c.t))
      out.push({ at: n.i, text: `${c.title} (${c.t}) and ${n.title} (${n.t}) are ${toMin(n.t) - toMin(c.t)} min apart for ${c.owner}. Check the hand-over.` });
    if (n && toMin(n.t) === toMin(c.t))
      out.push({ at: n.i, text: `${c.title} and ${n.title} are both at ${c.t}.` });
    if (doors && /sound ?check|rehearsal|load-?in|tech/i.test(c.title) && toMin(c.t) >= toMin(doors.t))
      out.push({ at: c.i, text: `${c.title} (${c.t}) runs after doors open (${doors.t}). Suggested: finish by ${fmt(toMin(doors.t) - 30)}.` });
  }
  return out;
}

/** Move one cue to a new time; "following" shifts every later cue by the same amount. */
export function shiftCues(cues, index, newTime, mode) {
  const to = toMin(newTime);
  if (to == null || !cues[index]) return null;
  const delta = to - toMin(cues[index].t);
  if (delta === 0) return null;
  const base = toMin(cues[index].t);
  let shifted = 0;
  const next = cues.map((c, i) => {
    const fixed = /curfew|hard stop|licen[cs]e|last orders/i.test(c.title); // external hard stops never shift
    const move = i === index || (mode === "following" && toMin(c.t) > base && !fixed);
    if (!move) return { ...c };
    shifted++;
    return { ...c, was: c.was ?? c.t, t: fmt(toMin(c.t) + delta) };
  });
  next.sort((a, b) => toMin(a.t) - toMin(b.t));
  return { cues: next, delta, shifted };
}

/** Notes the producer can approve and send themselves. Nothing is sent from here. */
export function draftNotes(cues, cause) {
  const moved = cues.filter((c) => c.was && c.was !== c.t);
  const by = new Map();
  for (const c of moved) { if (!by.has(c.owner)) by.set(c.owner, []); by.get(c.owner).push(c); }
  return [...by.entries()].map(([owner, list]) => ({
    to: owner === "Production" ? "Crew" : owner,
    body: `Schedule update (${cause}). ${list.map((c) => `${c.title}: ${c.was} to ${c.t}`).join("; ")}. Please confirm you can meet the new times.`,
  }));
}
