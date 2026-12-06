import { timingSafeEqual } from "crypto";

/** Constant-time string comparison. Different lengths compare false without leaking where they differ. */
export function safeEqual(a: string | null | undefined, b: string | null | undefined): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

/** True when the request carries the shared drain secret. Fails closed when the secret is unset. */
export function hasDrainSecret(req: Request): boolean {
  const secret = process.env.DRAIN_SECRET;
  return !!secret && safeEqual(req.headers.get("x-drain-secret"), secret);
}
