import { normalizeInput } from "./normalize-input.js";

const SIZE_UNIT_MAP = {
  b: "c",
  byte: "c",
  bytes: "c",
  kb: "k",
  kib: "k",
  mb: "m",
  mib: "m",
  gb: "g",
  gib: "g",
  tb: "t",
  tib: "t"
};

const TARGET_ALIAS_MAP = new Map([
  ["downloads", "~/Downloads"],
  ["~/downloads", "~/Downloads"],
  ["$home/downloads", "~/Downloads"],
  ["documents", "~/Documents"],
  ["~/documents", "~/Documents"],
  ["$home/documents", "~/Documents"],
  ["desktop", "~/Desktop"],
  ["~/desktop", "~/Desktop"],
  ["$home/desktop", "~/Desktop"]
]);

function parseSizeClause(text) {
  const sizeMatch = text.match(
    /(?:larger than|over|greater than|above)\s+(\d+(?:\.\d+)?)\s*(bytes?|b|kb|kib|mb|mib|gb|gib|tb|tib)/i
  );
  if (!sizeMatch) {
    return null;
  }

  const rawValue = Number.parseFloat(sizeMatch[1]);
  const rawUnit = sizeMatch[2].toLowerCase();
  const findSuffix = SIZE_UNIT_MAP[rawUnit];
  if (!Number.isFinite(rawValue) || !findSuffix) {
    return null;
  }

  if (Number.isInteger(rawValue)) {
    return {
      rawValue,
      rawUnit,
      display: `${rawValue} ${rawUnit.toUpperCase()}`,
      findSizeArgument: `+${rawValue}${findSuffix}`
    };
  }

  const multipliers = { c: 1, k: 1024, m: 1024 ** 2, g: 1024 ** 3, t: 1024 ** 4 };
  const bytes = Math.ceil(rawValue * multipliers[findSuffix]);
  return {
    rawValue,
    rawUnit,
    display: `${rawValue} ${rawUnit.toUpperCase()}`,
    findSizeArgument: `+${bytes}c`
  };
}

function stripTrailingPunctuation(value) {
  const trimmed = value.trim();
  if (trimmed === "." || trimmed === "..") {
    return trimmed;
  }

  let output = trimmed.replace(/[!?;:,]+$/g, "");
  if (output.endsWith(".") && !output.endsWith("..")) {
    output = output.slice(0, -1);
  }

  return output.trim();
}

function stripWrappingQuotes(value) {
  const startsWithDouble = value.startsWith('"') && value.endsWith('"');
  const startsWithSingle = value.startsWith("'") && value.endsWith("'");
  if (startsWithDouble || startsWithSingle) {
    return value.slice(1, -1).trim();
  }
  return value;
}

function parseTarget(rawText) {
  const targetMatch = rawText.match(/\b(?:in|inside|within)\b\s+(.+)$/i);
  if (!targetMatch) {
    return { target: null, targetSource: null, ambiguous: false };
  }

  const targetSource = stripTrailingPunctuation(targetMatch[1].trim());
  const rawTarget = stripWrappingQuotes(targetSource);
  const normalizedTarget = rawTarget.toLowerCase();

  if (!rawTarget) {
    return { target: null, targetSource, ambiguous: true };
  }

  if (/\s/.test(rawTarget)) {
    return { target: null, targetSource, ambiguous: true };
  }

  if (TARGET_ALIAS_MAP.has(normalizedTarget)) {
    return { target: TARGET_ALIAS_MAP.get(normalizedTarget), targetSource, ambiguous: false };
  }

  if (
    rawTarget.startsWith("/") ||
    rawTarget.startsWith("~/") ||
    rawTarget === "~" ||
    rawTarget === "." ||
    rawTarget === ".." ||
    rawTarget.startsWith("./") ||
    rawTarget.startsWith("../") ||
    rawTarget.includes("*")
  ) {
    return { target: rawTarget, targetSource, ambiguous: false };
  }

  // Deterministic fail-safe: only aliases and explicit path-like targets are supported.
  return { target: null, targetSource, ambiguous: true };
}

function detectBroadDeletionLanguage(text) {
  return /(everywhere|all files|entire system|whole system|everything)\b/i.test(text);
}

export function parseIntent(rawInput) {
  const { raw, normalized } = normalizeInput(rawInput);
  const deletionPhraseMatch = /\b(delete|remove)\s+files?\b/i.test(normalized);
  const sizeClause = parseSizeClause(normalized);
  const { target, targetSource, ambiguous } = parseTarget(raw, normalized);
  const broadDeletion = detectBroadDeletionLanguage(normalized);

  const isSupportedDeleteLargeFilesIntent = Boolean(deletionPhraseMatch && sizeClause && !ambiguous);
  const intentId = isSupportedDeleteLargeFilesIntent
    ? "delete_large_files_in_directory"
    : "unsupported";

  const summary =
    isSupportedDeleteLargeFilesIntent && target
      ? `Delete files larger than ${sizeClause.rawValue} ${sizeClause.rawUnit.toUpperCase()} in ${target}`
      : "Unsupported or ambiguous request";

  return {
    rawInput: raw,
    normalizedInput: normalized,
    intentId,
    operation: isSupportedDeleteLargeFilesIntent ? "delete_large_files" : "unknown",
    supported: isSupportedDeleteLargeFilesIntent,
    filters: {
      minSize: sizeClause
    },
    target,
    targetSource,
    broadDeletion,
    summary
  };
}
