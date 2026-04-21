import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseDeleteLargeFilesTemplate } from "./command-parser.js";
import { runFindCommand } from "./shell-executor.js";
import { runBulkDeleteConfirmation, runConfirmation } from "../confirm/confirmation-layer.js";

function splitNullSeparatedPaths(rawOutput) {
  return rawOutput.split("\u0000").map((value) => value.trim()).filter(Boolean);
}

function splitStderrLines(stderr) {
  return String(stderr ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function normalizePathForCompare(targetPath) {
  if (targetPath === "/") {
    return "/";
  }
  return String(targetPath).replace(/\/+$/, "");
}

function isFatalFindAccessMessage(message) {
  const text = String(message ?? "").toLowerCase();
  return (
    text.includes("no such file or directory") ||
    text.includes("permission denied") ||
    text.includes("operation not permitted")
  );
}

function parseFindScanWarnings(stderr, resolvedTarget) {
  const warnings = splitStderrLines(stderr);
  if (warnings.length === 0) {
    return {
      warnings,
      targetUnavailable: false
    };
  }

  const normalizedTarget = normalizePathForCompare(resolvedTarget);
  const targetUnavailable = warnings.some((line) => {
    const match = line.match(/^find:\s+(.+?):\s+(.+)$/i);
    if (!match) {
      return false;
    }

    const reportedPath = normalizePathForCompare(match[1].replace(/^['"`]|['"`]$/g, ""));
    const message = match[2];
    return reportedPath === normalizedTarget && isFatalFindAccessMessage(message);
  });

  return {
    warnings,
    targetUnavailable
  };
}

function normalizeSizeArgForPlatform(sizeArg) {
  const parsed = /^([+-]?)(\d+)([ckmgt])$/i.exec(String(sizeArg ?? ""));
  if (!parsed) {
    return sizeArg;
  }

  const [, sign, count, rawSuffix] = parsed;
  const suffix = rawSuffix.toLowerCase();

  // BSD find rejects lowercase m/g/t, while GNU find accepts uppercase forms.
  if (process.platform === "darwin" && (suffix === "m" || suffix === "g" || suffix === "t")) {
    return `${sign}${count}${suffix.toUpperCase()}`;
  }

  return `${sign}${count}${suffix}`;
}

async function listMatchingFiles(target, sizeArg) {
  const resolvedTarget = expandHomeDirectory(target);
  const availability = await checkTargetAvailability(resolvedTarget);

  if (!availability.ok) {
    return {
      ok: false,
      reason: availability.reason,
      target,
      resolvedTarget,
      message: availability.message
    };
  }

  const effectiveSizeArg = normalizeSizeArgForPlatform(sizeArg);
  const result = await runFindCommand([resolvedTarget, "-type", "f", "-size", effectiveSizeArg, "-print0"]);
  const matchedFiles = splitNullSeparatedPaths(result.stdout);
  const scanWarnings = parseFindScanWarnings(result.stderr, resolvedTarget);

  if (result.code === 0) {
    return {
      ok: true,
      matchedFiles,
      target,
      resolvedTarget,
      scanWarnings: scanWarnings.warnings,
      partialScanError: false
    };
  }

  if (scanWarnings.targetUnavailable) {
    return {
      ok: false,
      reason: "target_unavailable",
      target,
      resolvedTarget,
      message: `Cannot access ${target}. No files were deleted.`
    };
  }

  if (scanWarnings.warnings.length > 0) {
    return {
      ok: true,
      matchedFiles,
      target,
      resolvedTarget,
      scanWarnings: scanWarnings.warnings,
      partialScanError: true
    };
  }

  const error = new Error(`find exited with code ${result.code}`);
  error.code = result.code;
  error.stderr = result.stderr;
  throw error;
}

function expandHomeDirectory(target) {
  if (target === "~") {
    return os.homedir();
  }

  if (target.startsWith("~/")) {
    return path.join(os.homedir(), target.slice(2));
  }

  return target;
}

async function checkTargetAvailability(resolvedTarget) {
  try {
    const stats = await fs.stat(resolvedTarget);
    if (!stats.isDirectory()) {
      return {
        ok: false,
        reason: "target_not_directory",
        message: `Target is not a directory: ${resolvedTarget}. No files were deleted.`
      };
    }
    await fs.access(resolvedTarget, fs.constants.R_OK | fs.constants.X_OK);
    return { ok: true };
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      return {
        ok: false,
        reason: "target_not_found",
        message: `Target directory was not found. No files were deleted.`
      };
    }

    if (error?.code === "EACCES" || error?.code === "EPERM") {
      return {
        ok: false,
        reason: "target_inaccessible",
        message: `Target directory is not accessible. No files were deleted.`
      };
    }

    throw error;
  }
}

async function sumFileSizes(paths) {
  let bytes = 0;
  for (const path of paths) {
    try {
      const stats = await fs.stat(path);
      bytes += stats.size;
    } catch {
      // Skip files that disappear between preview and stat.
    }
  }
  return bytes;
}

function toGiBString(bytes) {
  const gib = bytes / 1024 ** 3;
  return `${gib.toFixed(2)} GB`;
}

async function deleteListedFiles(paths) {
  let deletedCount = 0;

  for (const filePath of paths) {
    try {
      await fs.unlink(filePath);
      deletedCount += 1;
    } catch (error) {
      if (error?.code !== "ENOENT") {
        throw error;
      }
    }
  }

  return deletedCount;
}

export async function executePlan(plan, { mode, prompt, logger }) {
  const parsed = parseDeleteLargeFilesTemplate(plan);
  if (!parsed.ok) {
    const blocked = {
      status: "blocked",
      reason: parsed.reason,
      message: "Execution blocked: plan does not match a supported deterministic template."
    };
    logger.log("execution_blocked", blocked);
    return blocked;
  }

  if (plan.risk?.level === "blocked") {
    const blocked = {
      status: "blocked",
      reason: "policy_blocked",
      message: plan.policyDecision?.message ?? "Request blocked by policy."
    };
    logger.log("execution_blocked", blocked);
    return blocked;
  }

  const { target, sizeArg } = parsed;
  const listed = await listMatchingFiles(target, sizeArg);
  if (!listed.ok) {
    const unavailable = {
      status: "target_unavailable",
      mode,
      target,
      reason: listed.reason,
      message: listed.message,
      fileCount: 0,
      bytes: 0,
      bytesDisplay: toGiBString(0),
      matchedFiles: []
    };
    logger.log("execution_target_unavailable", unavailable);
    return unavailable;
  }

  const matchedFiles = listed.matchedFiles;
  const matchedBytes = await sumFileSizes(matchedFiles);
  const scanWarnings = listed.scanWarnings ?? [];
  const partialScanError = listed.partialScanError ?? false;

  if (matchedFiles.length === 0) {
    const noMatches = {
      status: "no_matches",
      mode,
      target,
      fileCount: 0,
      bytes: 0,
      bytesDisplay: toGiBString(0),
      matchedFiles: [],
      scanWarnings,
      partialScanError
    };
    logger.log("execution_no_matches", noMatches);
    return noMatches;
  }

  if (mode === "sandbox") {
    const simulated = {
      status: "simulated",
      mode,
      target,
      fileCount: matchedFiles.length,
      bytes: matchedBytes,
      bytesDisplay: toGiBString(matchedBytes),
      matchedFiles,
      scanWarnings,
      partialScanError
    };
    logger.log("execution_simulated", simulated);
    return simulated;
  }

  const confirmation = await runConfirmation(plan, { mode, prompt });
  logger.log("confirmation_result", confirmation);

  if (confirmation.status !== "confirmed") {
    return {
      status: "canceled",
      mode,
      confirmation,
      fileCount: matchedFiles.length,
      target,
      matchedFiles,
      scanWarnings,
      partialScanError
    };
  }

  const bulkConfirmation = await runBulkDeleteConfirmation({
    prompt,
    matchedFiles
  });
  logger.log("bulk_confirmation_result", bulkConfirmation);

  if (bulkConfirmation.status !== "confirmed") {
    const remainingFiles = bulkConfirmation.filesToDelete ?? matchedFiles;
    return {
      status: "canceled",
      mode,
      confirmation: bulkConfirmation,
      fileCount: remainingFiles.length,
      target,
      matchedFiles: remainingFiles,
      savedFiles: bulkConfirmation.filesSaved ?? [],
      scanWarnings,
      partialScanError
    };
  }

  const filesToDelete = bulkConfirmation.filesToDelete ?? matchedFiles;
  const deletedBytes = await sumFileSizes(filesToDelete);
  const deletedCount = await deleteListedFiles(filesToDelete);

  const executed = {
    status: "executed",
    mode,
    target,
    fileCount: deletedCount,
    bytes: deletedBytes,
    bytesDisplay: toGiBString(deletedBytes),
    matchedFiles: filesToDelete,
    savedFiles: bulkConfirmation.filesSaved ?? [],
    originallyMatchedFiles: matchedFiles,
    originallyMatchedBytes: matchedBytes,
    scanWarnings,
    partialScanError
  };
  logger.log("execution_completed", executed);
  return executed;
}
