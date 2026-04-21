# Natural Language Linux Terminal - Terminal Interaction Specification (Stage 2)

## Purpose
Define deterministic terminal interaction patterns for:
- command explanation before execution
- confirmation layers with higher friction for destructive actions
- sandbox mode messaging and behavior

This document is design/spec only and does not define implementation internals.

## Interaction Model Overview
Each user request moves through fixed states:
1. `intent_received`
2. `plan_preview`
3. `risk_decision`
4. `confirmation`
5. `execution_or_simulation`
6. `result_and_next_step`

No command runs before states 2-4 complete.

## Standard CLI Turn Structure
For every request, the CLI must present in this order:
1. Intent summary in plain language
2. Exact command(s) that would run
3. Effect preview (what changes, where)
4. Risk level (`low`, `medium`, `high`, `blocked`)
5. Required user action (confirm/edit/cancel)

### Preview Block Template
```text
Intent
  Delete files larger than 1 GB in ~/Downloads

Planned command(s)
  find ~/Downloads -type f -size +1G -print
  find ~/Downloads -type f -size +1G -delete

Expected effect
  Permanently deletes matching files in ~/Downloads.
  Estimated impact: N files (computed before deletion).

Risk level
  HIGH (destructive: irreversible file deletion)
```

## Command Explanation Pattern
When showing command(s), each command must include a one-line explanation:
- `find ... -print`: "Lists files matching the filter so you can review targets."
- `find ... -delete`: "Deletes each matched file permanently."

Rule: explanations must be action-oriented, avoid shell jargon, and explicitly call out irreversibility when applicable.

## Confirmation Layer Spec

### Risk to Confirmation Mapping
- `low` (read-only): single-step confirm or auto-run if user enabled auto-confirm for low-risk
- `medium` (writes/modifies): explicit yes/no prompt defaulting to `No`
- `high` (destructive/irreversible): typed confirmation token + optional second confirmation step
- `blocked`: no confirmation offered; provide safe alternatives

### High-Friction Confirmation Requirements (High Risk)
For high-risk actions, all are required:
1. Show destructive warning line first
2. Require typed token (not single keypress)
3. Token includes scoped target context
4. Timeout or retry limit before cancel

Recommended token format:
- `DELETE <normalized-target>`
- Example: `DELETE ~/Downloads`

### Safe Confirmation Copy Example
User prompt: `delete files larger than 1GB in downloads`

```text
Safety check: This action permanently deletes files and cannot be undone.
Type DELETE ~/Downloads to continue, or type cancel to abort:
```

If token mismatch:
```text
Confirmation did not match. No files were deleted.
Expected: DELETE ~/Downloads
```

If user cancels:
```text
Canceled. No filesystem changes were made.
```

## Sandbox Mode Messaging and Behavior

### Behavior Contract
When sandbox mode is ON:
- Never execute destructive command variants
- Show simulation output and predicted impact only
- Offer exact steps to run live mode

When sandbox mode is OFF (live mode):
- Require normal confirmation flow by risk level
- Show explicit live execution banner before run

### Sandbox Banner Copy
```text
SANDBOX MODE: No destructive changes will be applied.
Commands are simulated for preview and safety validation.
```

### Live Mode Banner Copy
```text
LIVE MODE: Commands may change your filesystem.
Proceed only if the plan and targets are correct.
```

### Sandbox Example for Prompt
User prompt: `delete files larger than 1GB in downloads`

```text
SANDBOX MODE: No destructive changes will be applied.
Simulation plan:
  1) find ~/Downloads -type f -size +1G -print
  2) find ~/Downloads -type f -size +1G -delete   [simulated only]
Predicted result: 14 files would be deleted (2.8 GB reclaimed).
To execute for real, rerun with live mode enabled.
```

## Error and Recovery Messaging
- Ambiguous path:
```text
I found multiple possible targets for "downloads".
Choose one path to continue:
  1) ~/Downloads
  2) /mnt/shared/downloads
No command has been run.
```
- Unsafe broad request:
```text
Request blocked: target scope is too broad for deletion.
Try adding a directory boundary (for example: ~/Downloads).
```
- Permission failure:
```text
Execution stopped: insufficient permissions for one or more files.
No additional delete operations were attempted after the failure.
```

## Non-Functional UX Requirements
- Default focus is safety over speed.
- All destructive previews include irreversible warning text.
- All cancel paths confirm no changes were applied.
- Dry-run/sandbox and live mode must be visually and textually distinct.
