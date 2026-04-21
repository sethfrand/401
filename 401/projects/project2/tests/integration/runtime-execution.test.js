import test from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { executePlan } from "../../src/runtime/execution-engine.js";
import { createExecutionLogger } from "../../src/logging/execution-logger.js";

async function createTempFiles(baseDir) {
  const target = path.join(baseDir, "downloads");
  await fs.mkdir(target, { recursive: true });

  const largeFile = path.join(target, "large.bin");
  const smallFile = path.join(target, "small.bin");

  await fs.writeFile(largeFile, Buffer.alloc(1_200_000));
  await fs.writeFile(smallFile, Buffer.alloc(512));

  return { target, largeFile, smallFile };
}

async function createTempFilesWithManyLarge(baseDir) {
  const target = path.join(baseDir, "downloads");
  await fs.mkdir(target, { recursive: true });

  const largeA = path.join(target, "large-a.bin");
  const largeB = path.join(target, "large-b.bin");
  const largeC = path.join(target, "large-c.bin");
  const smallFile = path.join(target, "small.bin");

  await fs.writeFile(largeA, Buffer.alloc(1_200_000));
  await fs.writeFile(largeB, Buffer.alloc(1_300_000));
  await fs.writeFile(largeC, Buffer.alloc(1_400_000));
  await fs.writeFile(smallFile, Buffer.alloc(512));

  return { target, largeA, largeB, largeC, smallFile };
}

function createPlan(target) {
  return {
    intent: {
      id: "delete_large_files_in_directory",
      summary: `Delete files larger than 1 MB in ${target}`,
      target
    },
    plannedCommands: [
      {
        command: `find ${target} -type f -size +1m -print`,
        explanation: "Lists files matching the filter so you can review targets."
      },
      {
        command: `find ${target} -type f -size +1m -delete`,
        explanation: "Deletes each matched file permanently."
      }
    ],
    expectedEffect: `Permanently deletes matching files in ${target}.`,
    risk: {
      level: "high",
      rationale: "Destructive operation: permanently deletes files."
    },
    requiredUserAction: {
      type: "typed_confirmation",
      prompt: `Safety check: Permanent deletion ahead. Type DELETE ${target} to continue, or type cancel:`,
      token: `DELETE ${target}`
    },
    policyDecision: {
      status: "allowed"
    }
  };
}

test("sandbox mode simulates and does not delete files", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-sandbox-"));
  const { target, largeFile, smallFile } = await createTempFiles(baseDir);
  const plan = createPlan(target);
  const logger = createExecutionLogger();

  const result = await executePlan(plan, {
    mode: "sandbox",
    prompt: async () => "DELETE never-used",
    logger
  });

  assert.equal(result.status, "simulated");
  assert.equal(result.fileCount, 1);
  assert.equal(result.matchedFiles.length, 1);
  assert.equal(result.matchedFiles[0], largeFile);

  await assert.doesNotReject(() => fs.stat(largeFile));
  await assert.doesNotReject(() => fs.stat(smallFile));
});

test("live mode executes only after explicit typed confirmation", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-live-"));
  const { target, largeFile, smallFile } = await createTempFiles(baseDir);
  const plan = createPlan(target);
  const logger = createExecutionLogger();

  const answers = [`DELETE ${target}`, "yes"];
  let index = 0;
  const result = await executePlan(plan, {
    mode: "live",
    prompt: async () => answers[index++],
    logger
  });

  assert.equal(result.status, "executed");
  assert.equal(result.fileCount, 1);
  assert.equal(result.matchedFiles.length, 1);
  assert.equal(result.matchedFiles[0], largeFile);
  await assert.rejects(() => fs.stat(largeFile));
  await assert.doesNotReject(() => fs.stat(smallFile));
});

test("live mode cancels when typed confirmation does not match", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-live-cancel-"));
  const { target, largeFile } = await createTempFiles(baseDir);
  const plan = createPlan(target);
  const logger = createExecutionLogger();

  const result = await executePlan(plan, {
    mode: "live",
    prompt: async () => "invalid token",
    logger
  });

  assert.equal(result.status, "canceled");
  await assert.doesNotReject(() => fs.stat(largeFile));
});

test("live mode cancels if final bulk confirmation is declined", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-live-bulk-cancel-"));
  const { target, largeFile } = await createTempFiles(baseDir);
  const plan = createPlan(target);
  const logger = createExecutionLogger();
  const answers = [`DELETE ${target}`, "no"];
  let index = 0;

  const result = await executePlan(plan, {
    mode: "live",
    prompt: async () => answers[index++],
    logger
  });

  assert.equal(result.status, "canceled");
  assert.equal(result.confirmation.reason, "bulk_yes_declined");
  assert.equal(result.matchedFiles.length, 1);
  assert.equal(result.matchedFiles[0], largeFile);
  await assert.doesNotReject(() => fs.stat(largeFile));
});

test("live mode supports save indexes and deletes only remaining files", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-live-save-indexes-"));
  const { target, largeA, largeB, largeC, smallFile } = await createTempFilesWithManyLarge(baseDir);
  const plan = createPlan(target);
  const logger = createExecutionLogger();
  const answers = [`DELETE ${target}`, "save 2", "yes"];
  let index = 0;

  const result = await executePlan(plan, {
    mode: "live",
    prompt: async () => answers[index++],
    logger
  });

  assert.equal(result.status, "executed");
  assert.equal(result.fileCount, 2);
  assert.deepEqual(result.savedFiles, [largeB]);
  assert.equal(result.matchedFiles.includes(largeA), true);
  assert.equal(result.matchedFiles.includes(largeC), true);
  assert.equal(result.matchedFiles.includes(largeB), false);

  await assert.rejects(() => fs.stat(largeA));
  await assert.doesNotReject(() => fs.stat(largeB));
  await assert.rejects(() => fs.stat(largeC));
  await assert.doesNotReject(() => fs.stat(smallFile));
});

test("live mode save all cancels without deleting files", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-live-save-all-"));
  const { target, largeA, largeB, largeC } = await createTempFilesWithManyLarge(baseDir);
  const plan = createPlan(target);
  const logger = createExecutionLogger();
  const answers = [`DELETE ${target}`, "save 1,2,3"];
  let index = 0;

  const result = await executePlan(plan, {
    mode: "live",
    prompt: async () => answers[index++],
    logger
  });

  assert.equal(result.status, "canceled");
  assert.equal(result.confirmation.reason, "bulk_all_saved");
  assert.deepEqual(result.savedFiles.sort(), [largeA, largeB, largeC].sort());
  await assert.doesNotReject(() => fs.stat(largeA));
  await assert.doesNotReject(() => fs.stat(largeB));
  await assert.doesNotReject(() => fs.stat(largeC));
});

test("returns no_matches when no files satisfy deletion criteria", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-no-matches-"));
  const target = path.join(baseDir, "downloads");
  await fs.mkdir(target, { recursive: true });
  await fs.writeFile(path.join(target, "small.bin"), Buffer.alloc(1024));

  const plan = createPlan(target);
  const logger = createExecutionLogger();

  const result = await executePlan(plan, {
    mode: "live",
    prompt: async () => "unused",
    logger
  });

  assert.equal(result.status, "no_matches");
  assert.equal(result.fileCount, 0);
  assert.deepEqual(result.matchedFiles, []);
});

test("expands ~/Downloads during execution without changing plan target text", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-tilde-expand-"));
  const fakeHome = path.join(baseDir, "home");
  const downloads = path.join(fakeHome, "Downloads");
  await fs.mkdir(downloads, { recursive: true });
  const largeFile = path.join(downloads, "movie.bin");
  await fs.writeFile(largeFile, Buffer.alloc(1_300_000));

  const originalHome = process.env.HOME;
  process.env.HOME = fakeHome;

  try {
    const plan = createPlan("~/Downloads");
    const logger = createExecutionLogger();
    const result = await executePlan(plan, {
      mode: "sandbox",
      prompt: async () => "unused",
      logger
    });

    assert.equal(result.status, "simulated");
    assert.equal(result.target, "~/Downloads");
    assert.equal(result.fileCount, 1);
    assert.equal(result.matchedFiles[0], largeFile);
  } finally {
    process.env.HOME = originalHome;
  }
});

test("expands ~/Documents during execution without changing plan target text", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-tilde-expand-docs-"));
  const fakeHome = path.join(baseDir, "home");
  const documents = path.join(fakeHome, "Documents");
  await fs.mkdir(documents, { recursive: true });
  const largeFile = path.join(documents, "report.bin");
  await fs.writeFile(largeFile, Buffer.alloc(1_300_000));

  const originalHome = process.env.HOME;
  process.env.HOME = fakeHome;

  try {
    const plan = createPlan("~/Documents");
    const logger = createExecutionLogger();
    const result = await executePlan(plan, {
      mode: "sandbox",
      prompt: async () => "unused",
      logger
    });

    assert.equal(result.status, "simulated");
    assert.equal(result.target, "~/Documents");
    assert.equal(result.fileCount, 1);
    assert.equal(result.matchedFiles[0], largeFile);
  } finally {
    process.env.HOME = originalHome;
  }
});

test("returns target_unavailable instead of throwing for missing ~/Downloads", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-missing-downloads-"));
  const fakeHome = path.join(baseDir, "home");
  await fs.mkdir(fakeHome, { recursive: true });

  const originalHome = process.env.HOME;
  process.env.HOME = fakeHome;

  try {
    const plan = createPlan("~/Downloads");
    const logger = createExecutionLogger();

    const result = await executePlan(plan, {
      mode: "sandbox",
      prompt: async () => "unused",
      logger
    });

    assert.equal(result.status, "target_unavailable");
    assert.equal(result.target, "~/Downloads");
    assert.equal(result.fileCount, 0);
    assert.deepEqual(result.matchedFiles, []);
  } finally {
    process.env.HOME = originalHome;
  }
});

test("treats partial find permission errors as warnings when matches are still found", async () => {
  const baseDir = await fs.mkdtemp(path.join(os.tmpdir(), "nlterm-partial-find-warning-"));
  const target = path.join(baseDir, "downloads");
  const blockedDir = path.join(target, "blocked");
  const visibleLargeFile = path.join(target, "visible-large.bin");
  const blockedLargeFile = path.join(blockedDir, "blocked-large.bin");

  await fs.mkdir(blockedDir, { recursive: true });
  await fs.writeFile(visibleLargeFile, Buffer.alloc(1_300_000));
  await fs.writeFile(blockedLargeFile, Buffer.alloc(1_500_000));
  await fs.chmod(blockedDir, 0o000);

  try {
    const plan = createPlan(target);
    const logger = createExecutionLogger();
    const result = await executePlan(plan, {
      mode: "sandbox",
      prompt: async () => "unused",
      logger
    });

    assert.equal(result.status, "simulated");
    assert.equal(result.fileCount, 1);
    assert.deepEqual(result.matchedFiles, [visibleLargeFile]);
    assert.equal(result.partialScanError, true);
    assert.equal(result.scanWarnings.length > 0, true);
    assert.equal(
      result.scanWarnings.some((line) => /permission denied/i.test(line)),
      true
    );
  } finally {
    await fs.chmod(blockedDir, 0o755);
  }
});
