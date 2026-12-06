import { z } from "zod";

// Rich response blocks an agent can attach to its room reply. Rendered as
// interactive cards in the team room. Keep `reply` as the plain-text summary:
// it is the fallback for email, notifications, and clients without blocks.
export const Block = z.discriminatedUnion("type", [
  // A question with tappable option buttons; tapping posts the answer as a
  // room message from the human.
  z.object({
    type: z.literal("question"),
    text: z.string().min(1).max(500),
    options: z.array(z.string().min(1).max(60)).min(2).max(4),
  }),
  z.object({
    type: z.literal("checklist"),
    title: z.string().min(1).max(140),
    items: z
      .array(z.object({ text: z.string().min(1).max(200), checked: z.boolean().default(false) }))
      .min(1)
      .max(15),
  }),
  // Minimal chart data, rendered as an inline SVG. Values are raw numbers.
  z.object({
    type: z.literal("chart"),
    kind: z.enum(["bar", "line"]).default("bar"),
    title: z.string().min(1).max(140),
    unit: z.string().max(20).optional(),
    points: z.array(z.object({ label: z.string().min(1).max(60), value: z.number() })).min(1).max(24),
  }),
  // A small table, for example a budget breakdown. Cells are plain text.
  z.object({
    type: z.literal("table"),
    title: z.string().min(1).max(140),
    columns: z.array(z.string().min(1).max(40)).min(2).max(5),
    rows: z.array(z.array(z.string().max(80)).min(1).max(5)).min(1).max(12),
  }),
  // Option cards the client can approve or ask to change. Approve posts "Approved: <label>".
  z.object({
    type: z.literal("options"),
    title: z.string().min(1).max(140),
    options: z
      .array(z.object({ label: z.string().min(1).max(80), detail: z.string().max(240).optional(), price: z.string().max(40).optional() }))
      .min(2)
      .max(4),
  }),
  // Anything that spends credits beyond this reply or leaves the platform waits here for a manager.
  z.object({
    type: z.literal("approval"),
    title: z.string().min(1).max(140),
    detail: z.string().max(400).default(""),
    effect: z.enum(["spend", "external"]).default("external"),
    cost: z.string().max(60).optional(),
  }),
  // A vendor email the Vendor Liaison drafted. Nothing sends until a manager approves these exact words.
  z.object({
    type: z.literal("email_draft"),
    vendor: z.string().min(1).max(120),
    to: z.string().min(3).max(200),
    subject: z.string().min(1).max(200),
    body: z.string().min(1).max(3000),
    draftId: z.string().max(60).optional(),
  }),
  // Added by the platform (never by an agent) when a reply used web results.
  z.object({
    type: z.literal("sources"),
    items: z.array(z.object({ title: z.string().max(140), url: z.string().url().max(500) })).min(1).max(5),
  }),
  // Added by the platform (never by an agent) when someone attaches a file to the room.
  z.object({
    type: z.literal("file"),
    name: z.string().max(200),
    size: z.number(),
    mime: z.string().max(100),
    path: z.string().max(500),
  }),
]);
export type Block = z.infer<typeof Block>;

// Tolerant validator for rows coming back from the DB: anything that fails
// validation is dropped so a bad block never breaks the room.
export function safeBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  const out: Block[] = [];
  for (const b of raw) {
    const p = Block.safeParse(b);
    if (p.success) out.push(p.data);
  }
  return out.slice(0, 5);
}
