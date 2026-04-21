import deletionPolicy from "../../config/policies/deletion-policy.json" with { type: "json" };

function blocked(reasonCode, message) {
  return { status: "blocked", reasonCode, message };
}

function allowed(reasonCode, message) {
  return { status: "allowed", reasonCode, message };
}

function normalizeTargetForComparison(target) {
  const trimmed = String(target ?? "").trim();
  if (!trimmed) {
    return "";
  }

  if (trimmed === "/") {
    return "/";
  }

  return trimmed.replace(/\/+$/, "");
}

function isWildcardOnlyScope(target) {
  const text = String(target ?? "").trim();
  return /[*?\[]/.test(text) && /^[~./*?\[\]-]+$/.test(text);
}

export function evaluateDeletionPolicy(parsedIntent) {
  if (!parsedIntent.supported) {
    return blocked("unsupported_intent", "Request is not supported by the Stage 3 planner.");
  }

  if (parsedIntent.operation !== "delete_large_files") {
    return blocked("unsupported_operation", "Only delete-large-files operation is supported.");
  }

  if (parsedIntent.broadDeletion) {
    return blocked(
      "broad_scope_language",
      "Request blocked: target scope is too broad for deletion."
    );
  }

  if (!parsedIntent.target) {
    return blocked(
      "missing_target_scope",
      "Request blocked: specify a directory boundary (for example: ~/Downloads)."
    );
  }

  const normalizedTarget = normalizeTargetForComparison(parsedIntent.target);
  if (!normalizedTarget) {
    return blocked(
      "missing_target_scope",
      "Request blocked: specify a directory boundary (for example: ~/Downloads)."
    );
  }

  if (isWildcardOnlyScope(normalizedTarget)) {
    return blocked(
      "blocked_target",
      `Request blocked: target "${parsedIntent.target}" is too broad for deletion.`
    );
  }

  if (deletionPolicy.blockedTargets.includes(normalizedTarget)) {
    return blocked(
      "blocked_target",
      `Request blocked: target "${parsedIntent.target}" is too broad for deletion.`
    );
  }

  return allowed("target_scope_accepted", "Target scope is constrained and accepted.");
}

export function classifyRisk(policyDecision, parsedIntent) {
  if (policyDecision.status === "blocked") {
    return {
      level: "blocked",
      rationale: policyDecision.message
    };
  }

  if (parsedIntent.operation === "delete_large_files") {
    return {
      level: "high",
      rationale: "Destructive operation: permanently deletes files."
    };
  }

  return {
    level: "low",
    rationale: "Read-only action."
  };
}
