import test from "node:test";
import assert from "node:assert/strict";
import { runBulkDeleteConfirmation, runConfirmation } from "../../src/confirm/confirmation-layer.js";

function buildPlan(requiredUserAction) {
  return {
    requiredUserAction
  };
}

test("skips confirmation in sandbox mode", async () => {
  const result = await runConfirmation(buildPlan({ type: "typed_confirmation", token: "DELETE ~/Downloads" }), {
    mode: "sandbox",
    prompt: async () => "DELETE ~/Downloads"
  });

  assert.equal(result.status, "skipped");
  assert.equal(result.reason, "sandbox_mode");
});

test("accepts medium-risk yes/no confirmation", async () => {
  const result = await runConfirmation(
    buildPlan({ type: "confirm_yes_no", prompt: "Run this action now? (yes/No)" }),
    {
      mode: "live",
      prompt: async () => "yes"
    }
  );

  assert.equal(result.status, "confirmed");
});

test("requires exact typed token for high-risk confirmation", async () => {
  const answers = ["DELETE ~/Download", "DELETE ~/Downloads"];
  let index = 0;

  const result = await runConfirmation(
    buildPlan({
      type: "typed_confirmation",
      prompt: "Type token:",
      token: "DELETE ~/Downloads"
    }),
    {
      mode: "live",
      prompt: async () => answers[index++]
    }
  );

  assert.equal(result.status, "confirmed");
  assert.equal(result.reason, "typed_match");
});

test("cancels high-risk confirmation after token mismatch retries", async () => {
  const result = await runConfirmation(
    buildPlan({
      type: "typed_confirmation",
      prompt: "Type token:",
      token: "DELETE ~/Downloads"
    }),
    {
      mode: "live",
      prompt: async () => "wrong"
    }
  );

  assert.equal(result.status, "canceled");
  assert.equal(result.reason, "typed_mismatch");
  assert.equal(result.expectedToken, "DELETE ~/Downloads");
});

test("accepts final bulk deletion confirmation on yes", async () => {
  const result = await runBulkDeleteConfirmation({
    prompt: async () => "yes",
    matchedFiles: ["/tmp/a", "/tmp/b"]
  });

  assert.equal(result.status, "confirmed");
  assert.equal(result.reason, "bulk_yes_accepted");
  assert.deepEqual(result.filesToDelete, ["/tmp/a", "/tmp/b"]);
  assert.deepEqual(result.filesSaved, []);
});

test("cancels final bulk deletion confirmation on default no", async () => {
  const result = await runBulkDeleteConfirmation({
    prompt: async () => "",
    matchedFiles: ["/tmp/a"]
  });

  assert.equal(result.status, "canceled");
  assert.equal(result.reason, "bulk_yes_declined");
  assert.deepEqual(result.filesToDelete, ["/tmp/a"]);
  assert.deepEqual(result.filesSaved, []);
});

test("supports save by index before final yes", async () => {
  const answers = ["save 2,4", "yes"];
  let index = 0;

  const result = await runBulkDeleteConfirmation({
    prompt: async () => answers[index++],
    matchedFiles: ["/tmp/a", "/tmp/b", "/tmp/c", "/tmp/d"]
  });

  assert.equal(result.status, "confirmed");
  assert.equal(result.reason, "bulk_yes_accepted");
  assert.deepEqual(result.filesToDelete, ["/tmp/a", "/tmp/c"]);
  assert.deepEqual(result.filesSaved, ["/tmp/d", "/tmp/b"]);
});

test("re-prompts when save syntax is invalid", async () => {
  const answers = ["save nope", "yes"];
  let index = 0;

  const result = await runBulkDeleteConfirmation({
    prompt: async () => answers[index++],
    matchedFiles: ["/tmp/a"]
  });

  assert.equal(result.status, "confirmed");
  assert.equal(result.reason, "bulk_yes_accepted");
  assert.deepEqual(result.filesToDelete, ["/tmp/a"]);
});

test("cancels when save excludes all listed files", async () => {
  const result = await runBulkDeleteConfirmation({
    prompt: async () => "save 1,2",
    matchedFiles: ["/tmp/a", "/tmp/b"]
  });

  assert.equal(result.status, "canceled");
  assert.equal(result.reason, "bulk_all_saved");
  assert.deepEqual(result.filesToDelete, []);
  assert.deepEqual(result.filesSaved, ["/tmp/b", "/tmp/a"]);
});
