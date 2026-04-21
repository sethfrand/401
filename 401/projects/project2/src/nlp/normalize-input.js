export function normalizeInput(rawInput) {
  const raw = String(rawInput ?? "").trim();
  const normalized = raw
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\s*([,.!?;:])\s*/g, "$1 ");

  return {
    raw,
    normalized: normalized.trim()
  };
}
