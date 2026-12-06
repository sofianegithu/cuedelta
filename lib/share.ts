import { createHmac } from "crypto";
import { safeEqual } from "@/lib/safe-compare";

// Stateless read-only share links for a project room. The token carries the
// project id and an expiry, signed with DRAIN_SECRET (already on every
// Worker), so no database table is needed. Links last 30 days.
const SEP = ".";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

function b64url(s: string | Buffer): string {
  return Buffer.from(s).toString("base64url");
}

// SHARE_SECRET signs client links. Until it is set, fall back to DRAIN_SECRET so existing links keep working.
function shareSecret(): string | undefined {
  return process.env.SHARE_SECRET || process.env.DRAIN_SECRET;
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function makeShareToken(projectId: string, epoch = 0): string | null {
  const secret = shareSecret();
  if (!secret) return null;
  const exp = Date.now() + TTL_MS;
  const payload = `${projectId}${SEP}${exp}${SEP}${epoch}`;
  return `${b64url(payload)}${SEP}${sign(payload, secret)}`;
}

export function verifyShareToken(token: string): { projectId: string; epoch: number } | null {
  const secret = shareSecret();
  if (!secret) return null;
  const [payloadB64, sig] = token.split(SEP);
  if (!payloadB64 || !sig) return null;
  const payload = Buffer.from(payloadB64, "base64url").toString("utf8");
  const expected = sign(payload, secret);
  if (!safeEqual(expected, sig)) return null;
  const [projectId, expS, epochS] = payload.split(SEP);
  const exp = Number(expS);
  if (!projectId || !Number.isFinite(exp) || exp < Date.now()) return null;
  return { projectId, epoch: Number(epochS ?? 0) || 0 };
}
