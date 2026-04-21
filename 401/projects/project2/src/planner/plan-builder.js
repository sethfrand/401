import { buildDeleteLargeFilesCommands, COMMAND_TEMPLATES } from "./command-templates.js";
import { classifyRisk, evaluateDeletionPolicy } from "../safety/policy-engine.js";

function buildRequiredAction(riskLevel, target) {
  if (riskLevel === "blocked") {
    return {
      type: "revise_request",
      prompt: "This request is blocked by safety policy. Revise the target and try again."
    };
  }

  if (riskLevel === "high") {
    return {
      type: "typed_confirmation",
      prompt: `Safety check: Permanent deletion ahead. Type DELETE ${target} to continue, or type cancel:`,
      token: `DELETE ${target}`
    };
  }

  if (riskLevel === "medium") {
    return {
      type: "confirm_yes_no",
      prompt: "Run this action now? (yes/No)"
    };
  }

  return {
    type: "none",
    prompt: "No confirmation required."
  };
}

function buildBlockedPlan(parsedIntent, policyDecision) {
  const risk = classifyRisk(policyDecision, parsedIntent);
  return {
    state: "plan_preview",
    intent: {
      id: parsedIntent.intentId,
      summary: parsedIntent.summary,
      operation: parsedIntent.operation,
      target: parsedIntent.target
    },
    plannedCommands: [],
    expectedEffect: "No commands will run because the request is blocked.",
    risk,
    requiredUserAction: buildRequiredAction(risk.level, parsedIntent.target ?? "~/Downloads"),
    policyDecision,
    meta: {
      deterministicTemplate: "none",
      supported: false
    }
  };
}

export function buildPlanPreview(parsedIntent) {
  const policyDecision = evaluateDeletionPolicy(parsedIntent);
  if (policyDecision.status === "blocked") {
    return buildBlockedPlan(parsedIntent, policyDecision);
  }

  const findSizeArgument = parsedIntent.filters.minSize.findSizeArgument;
  const commands = buildDeleteLargeFilesCommands(parsedIntent.target, findSizeArgument);
  const risk = classifyRisk(policyDecision, parsedIntent);

  return {
    state: "plan_preview",
    intent: {
      id: parsedIntent.intentId,
      summary: parsedIntent.summary,
      operation: parsedIntent.operation,
      target: parsedIntent.target
    },
    plannedCommands: commands,
    expectedEffect: `Permanently deletes matching files in ${parsedIntent.target}.`,
    risk,
    requiredUserAction: buildRequiredAction(risk.level, parsedIntent.target),
    policyDecision,
    meta: {
      deterministicTemplate: COMMAND_TEMPLATES[parsedIntent.intentId] ?? "unknown",
      supported: true
    }
  };
}
