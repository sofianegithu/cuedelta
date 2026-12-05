// Strip internal noise (memory ids, tooling references) from agent text before
// it reaches client-facing surfaces.
export function stripInternalNoise(text) {
  return String(text ?? "")
    .replace(/\(id:[0-9a-f-]{36}\)/gi, "")
    .replace(/\bmem:[0-9a-f-]{8,}\b/gi, "")
    .replace(/I used memory items?[^.]*\./gi, "")
    .replace(/\*\*/g, "")
    .replace(/\(see memory[^)]*\)/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
