function getModeBanner(mode) {
  if (mode === "live") {
    return "LIVE MODE: Commands may change your filesystem.\nProceed only if the plan and targets are correct.";
  }
  return "SANDBOX MODE active. Commands are simulated; no destructive changes are applied.";
}

function formatMatchedFileLines(matchedFiles) {
  if (!Array.isArray(matchedFiles) || matchedFiles.length === 0) {
    return "  (none)";
  }

  return matchedFiles.map((value, index) => `  ${index + 1}. ${value}`).join("\n");
}

function formatScanWarning(result) {
  if (!result?.partialScanError) {
    return "";
  }

  const warningLines = Array.isArray(result.scanWarnings) ? result.scanWarnings.filter(Boolean) : [];
  const summary =
    "Warning: Scan completed with non-fatal find errors. Some directories or files may have been skipped.";

  if (warningLines.length === 0) {
    return summary;
  }

  return [summary, ...warningLines.map((line) => `  ${line}`)].join("\n");
}

function appendScanWarning(message, result) {
  const warning = formatScanWarning(result);
  if (!warning) {
    return message;
  }
  return `${message}\n\n${warning}`;
}

export function formatPlanForTerminal(plan, { mode }) {
  const lines = [];
  lines.push(`Intent: ${plan.intent.summary}`);
  lines.push("");
  lines.push(getModeBanner(mode));
  lines.push("");
  lines.push("Planned command(s)");

  if ((plan.plannedCommands ?? []).length === 0) {
    lines.push("  (none)");
  } else {
    for (const command of plan.plannedCommands) {
      lines.push(`  ${command.command}`);
      lines.push(`    - ${command.explanation}`);
    }
  }

  lines.push("");
  lines.push("Expected effect");
  lines.push(`  ${plan.expectedEffect}`);
  lines.push("");
  lines.push("Risk level");
  lines.push(`  ${plan.risk.level.toUpperCase()} (${plan.risk.rationale})`);
  lines.push("");
  lines.push("Required action");

  if (mode === "sandbox") {
    lines.push("  To execute for real, rerun with --live and confirm.");
  } else {
    lines.push(`  ${plan.requiredUserAction.prompt}`);
  }

  return lines.join("\n");
}

export function formatExecutionResult(result, { mode, plan }) {
  if (result.status === "blocked") {
    return `Request blocked: ${result.message}`;
  }

  if (result.status === "canceled") {
    if (result.confirmation?.reason === "typed_mismatch") {
      return appendScanWarning([
        "Confirmation did not match. No files were deleted.",
        `Expected: ${result.confirmation.expectedToken}`
      ].join("\n"), result);
    }

    return appendScanWarning([
      `Deletion canceled. ${result.fileCount ?? 0} file(s) were queued:`,
      formatMatchedFileLines(result.matchedFiles),
      "No changes were made."
    ].join("\n"), result);
  }

  if (result.status === "no_matches") {
    return appendScanWarning(
      `No matching files found in ${result.target}. Nothing was deleted.`,
      result
    );
  }

  if (result.status === "target_unavailable") {
    return result.message ?? `Target directory ${result.target} is unavailable. Nothing was deleted.`;
  }

  if (result.status === "simulated") {
    return appendScanWarning([
      `Simulation complete. ${result.fileCount} files would be deleted from ${result.target} (${result.bytesDisplay}).`,
      "Files that would be deleted:",
      formatMatchedFileLines(result.matchedFiles),
      "To run for real, enable live mode. In live mode you can type save 1,3,5 to keep selected files."
    ].join("\n"), result);
  }

  if (result.status === "executed") {
    return appendScanWarning([
      `Completed. ${result.fileCount} files deleted from ${result.target}. Estimated space reclaimed: ${result.bytesDisplay}.`,
      "Deleted files:",
      formatMatchedFileLines(result.matchedFiles)
    ].join("\n"), result);
  }

  return `No execution result available for mode ${mode} and risk ${plan.risk.level}.`;
}
