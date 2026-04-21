const MAX_HIGH_RISK_ATTEMPTS = 3;

/**
 * @typedef {(prompt: string) => Promise<string>} PromptFn
 */

function normalizeAnswer(value) {
  return String(value ?? "").trim();
}

function isYesAnswer(answer) {
  const normalized = normalizeAnswer(answer).toLowerCase();
  return normalized === "yes" || normalized === "y";
}

function isNoAnswer(answer) {
  const normalized = normalizeAnswer(answer).toLowerCase();
  return normalized === "no" || normalized === "n";
}

function formatMatchedFilesList(paths) {
  if (paths.length === 0) {
    return "  (none)";
  }

  return paths.map((value, index) => `  ${index + 1}. ${value}`).join("\n");
}

function parseSaveIndices(answer, maxIndex) {
  const normalized = normalizeAnswer(answer);
  const match = /^save\s+(.+)$/i.exec(normalized);
  if (!match) {
    return null;
  }

  const rawIndices = match[1].split(",").map((value) => value.trim()).filter(Boolean);
  if (rawIndices.length === 0) {
    return { ok: false, reason: "save_missing_indices" };
  }

  const indices = [];
  for (const rawIndex of rawIndices) {
    if (!/^\d+$/.test(rawIndex)) {
      return { ok: false, reason: "save_invalid_indices_format" };
    }

    const parsedIndex = Number.parseInt(rawIndex, 10);
    if (parsedIndex < 1 || parsedIndex > maxIndex) {
      return { ok: false, reason: "save_index_out_of_range" };
    }

    indices.push(parsedIndex);
  }

  const uniqueSorted = [...new Set(indices)].sort((a, b) => b - a);
  return { ok: true, indices: uniqueSorted };
}

/**
 * Enforces confirmation friction by risk level.
 * In sandbox mode, confirmation is skipped because no destructive side effects occur.
 */
export async function runConfirmation(plan, { mode, prompt }) {
  if (mode === "sandbox") {
    return {
      status: "skipped",
      reason: "sandbox_mode"
    };
  }

  const action = plan.requiredUserAction;
  if (!action || action.type === "none") {
    return { status: "confirmed", reason: "not_required" };
  }

  if (action.type === "revise_request") {
    return { status: "blocked", reason: "policy_blocked" };
  }

  if (action.type === "confirm_yes_no") {
    const answer = await prompt(action.prompt);
    if (isYesAnswer(answer)) {
      return { status: "confirmed", reason: "yes_no_accepted" };
    }
    return { status: "canceled", reason: "yes_no_declined" };
  }

  if (action.type === "typed_confirmation") {
    const expected = action.token;
    for (let attempt = 1; attempt <= MAX_HIGH_RISK_ATTEMPTS; attempt += 1) {
      const answer = normalizeAnswer(await prompt(action.prompt));
      if (answer.toLowerCase() === "cancel") {
        return { status: "canceled", reason: "typed_cancel" };
      }

      if (answer === expected) {
        return { status: "confirmed", reason: "typed_match" };
      }
    }

    return {
      status: "canceled",
      reason: "typed_mismatch",
      expectedToken: expected
    };
  }

  return { status: "canceled", reason: "unknown_confirmation_type" };
}

export async function runBulkDeleteConfirmation({ prompt, matchedFiles }) {
  const filesToDelete = [...matchedFiles];
  const filesSaved = [];

  while (true) {
    const answer = await prompt(
      [
        `Final confirmation: ${filesToDelete.length} file(s) will be deleted.`,
        "Files targeted for deletion:",
        formatMatchedFilesList(filesToDelete),
        "Type yes to delete all listed files.",
        "Type save 1,3,5 to exclude indexed files from deletion.",
        "Type no, press Enter, or type cancel to abort."
      ].join("\n")
    );

    const normalized = normalizeAnswer(answer).toLowerCase();

    if (isYesAnswer(normalized)) {
      return {
        status: "confirmed",
        reason: "bulk_yes_accepted",
        filesToDelete,
        filesSaved
      };
    }

    if (normalized === "" || normalized === "cancel" || isNoAnswer(normalized)) {
      return {
        status: "canceled",
        reason: "bulk_yes_declined",
        filesToDelete,
        filesSaved
      };
    }

    const parsedSave = parseSaveIndices(answer, filesToDelete.length);
    if (!parsedSave || !parsedSave.ok) {
      continue;
    }

    const savedInThisRound = [];
    for (const oneBasedIndex of parsedSave.indices) {
      const removed = filesToDelete.splice(oneBasedIndex - 1, 1)[0];
      if (removed) {
        savedInThisRound.push(removed);
      }
    }
    filesSaved.push(...savedInThisRound);

    if (filesToDelete.length === 0) {
      return {
        status: "canceled",
        reason: "bulk_all_saved",
        filesToDelete,
        filesSaved
      };
    }
  }
}
