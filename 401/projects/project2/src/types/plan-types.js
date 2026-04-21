/**
 * @typedef {Object} PlannedCommand
 * @property {string} command
 * @property {string} explanation
 * @property {string} expectedEffect
 * @property {boolean} destructive
 *
 * @typedef {Object} RequiredUserAction
 * @property {"none"|"confirm_yes_no"|"typed_confirmation"|"revise_request"} type
 * @property {string} prompt
 * @property {string=} token
 *
 * @typedef {Object} PlanPreview
 * @property {"plan_preview"} state
 * @property {{ id: string, summary: string, operation: string, target: string|null }} intent
 * @property {PlannedCommand[]} plannedCommands
 * @property {string} expectedEffect
 * @property {{ level: "low"|"medium"|"high"|"blocked", rationale: string }} risk
 * @property {RequiredUserAction} requiredUserAction
 * @property {{ status: "allowed"|"blocked", reasonCode: string, message: string }} policyDecision
 * @property {{ deterministicTemplate: string, supported: boolean }} meta
 */

export {};
