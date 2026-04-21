import test from "node:test";
import assert from "node:assert/strict";
import { createPlanFromRequest } from "../../src/index.js";

test("builds deterministic high-risk plan for MVP prompt", () => {
  const plan = createPlanFromRequest("delete files larger than 1GB in downloads");

  assert.equal(plan.intent.id, "delete_large_files_in_directory");
  assert.equal(plan.intent.target, "~/Downloads");
  assert.equal(plan.policyDecision.status, "allowed");
  assert.equal(plan.risk.level, "high");
  assert.equal(plan.requiredUserAction.type, "typed_confirmation");
  assert.equal(plan.requiredUserAction.token, "DELETE ~/Downloads");
  assert.deepEqual(
    plan.plannedCommands.map((c) => c.command),
    [
      "find ~/Downloads -type f -size +1g -print",
      "find ~/Downloads -type f -size +1g -delete"
    ]
  );
});

test("supports close variants in unit and downloads casing", () => {
  const plan = createPlanFromRequest("DELETE files larger than 1 gb in DownLoads");

  assert.equal(plan.policyDecision.status, "allowed");
  assert.equal(plan.intent.target, "~/Downloads");
  assert.deepEqual(
    plan.plannedCommands.map((c) => c.command),
    [
      "find ~/Downloads -type f -size +1g -print",
      "find ~/Downloads -type f -size +1g -delete"
    ]
  );
});

test("supports documents and desktop aliases", () => {
  const documentsPlan = createPlanFromRequest("delete files larger than 500MB in documents");
  const desktopPlan = createPlanFromRequest("delete files larger than 2GB in desktop");

  assert.equal(documentsPlan.policyDecision.status, "allowed");
  assert.equal(documentsPlan.intent.target, "~/Documents");
  assert.deepEqual(
    documentsPlan.plannedCommands.map((c) => c.command),
    [
      "find ~/Documents -type f -size +500m -print",
      "find ~/Documents -type f -size +500m -delete"
    ]
  );

  assert.equal(desktopPlan.policyDecision.status, "allowed");
  assert.equal(desktopPlan.intent.target, "~/Desktop");
  assert.deepEqual(
    desktopPlan.plannedCommands.map((c) => c.command),
    [
      "find ~/Desktop -type f -size +2g -print",
      "find ~/Desktop -type f -size +2g -delete"
    ]
  );
});

test("supports absolute target paths", () => {
  const plan = createPlanFromRequest("delete files larger than 1GB in /tmp");

  assert.equal(plan.policyDecision.status, "allowed");
  assert.equal(plan.intent.target, "/tmp");
  assert.equal(plan.requiredUserAction.token, "DELETE /tmp");
  assert.deepEqual(
    plan.plannedCommands.map((c) => c.command),
    [
      "find /tmp -type f -size +1g -print",
      "find /tmp -type f -size +1g -delete"
    ]
  );
});

test("generates portable lowercase suffix for KB and GB thresholds", () => {
  const kbPlan = createPlanFromRequest("delete files larger than 1KB in downloads");
  const gbPlan = createPlanFromRequest("delete files larger than 3GB in downloads");

  assert.deepEqual(
    kbPlan.plannedCommands.map((c) => c.command),
    [
      "find ~/Downloads -type f -size +1k -print",
      "find ~/Downloads -type f -size +1k -delete"
    ]
  );

  assert.deepEqual(
    gbPlan.plannedCommands.map((c) => c.command),
    [
      "find ~/Downloads -type f -size +3g -print",
      "find ~/Downloads -type f -size +3g -delete"
    ]
  );
});

test("blocks broad unsafe deletion request", () => {
  const plan = createPlanFromRequest("delete files larger than 1GB everywhere");

  assert.equal(plan.policyDecision.status, "blocked");
  assert.equal(plan.risk.level, "blocked");
  assert.equal(plan.plannedCommands.length, 0);
  assert.equal(plan.requiredUserAction.type, "revise_request");
});

test("blocks missing target scope", () => {
  const plan = createPlanFromRequest("delete files larger than 1GB");

  assert.equal(plan.policyDecision.status, "blocked");
  assert.equal(plan.policyDecision.reasonCode, "missing_target_scope");
});

test("blocks non-allowed target paths", () => {
  const plan = createPlanFromRequest("delete files larger than 1GB in /");

  assert.equal(plan.policyDecision.status, "blocked");
  assert.equal(plan.policyDecision.reasonCode, "blocked_target");
});

test("blocks broad wildcard-only and dot-dot targets", () => {
  const wildcardPlan = createPlanFromRequest("delete files larger than 1GB in *");
  const dotDotPlan = createPlanFromRequest("delete files larger than 1GB in ..");

  assert.equal(wildcardPlan.policyDecision.status, "blocked");
  assert.equal(wildcardPlan.policyDecision.reasonCode, "blocked_target");
  assert.equal(dotDotPlan.policyDecision.status, "blocked");
  assert.equal(dotDotPlan.policyDecision.reasonCode, "blocked_target");
});

test("fails safely on ambiguous target phrase", () => {
  const plan = createPlanFromRequest("delete files larger than 1GB in my files");

  assert.equal(plan.policyDecision.status, "blocked");
  assert.equal(plan.policyDecision.reasonCode, "unsupported_intent");
});

test("returns blocked unsupported intent for non-delete request", () => {
  const plan = createPlanFromRequest("list files larger than 1GB in downloads");

  assert.equal(plan.policyDecision.status, "blocked");
  assert.equal(plan.policyDecision.reasonCode, "unsupported_intent");
});
