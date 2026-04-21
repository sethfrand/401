# Natural Language Linux Terminal - Sandbox and Confirmation Behavior Design (Stage 2)

## Decision Summary
1. Destructive actions always require typed confirmation in live mode.
2. Sandbox mode never performs destructive side effects.
3. Risk classification drives confirmation friction and copy.
4. User always sees exact command text before execution.

## Interaction Patterns

### Pattern A: Explain Before Run
- Show plain-language intent.
- Show exact command(s).
- Show command-by-command explanation.
- Show expected effect and scope.

Rationale:
- Builds trust by connecting natural language to concrete shell behavior.
- Reduces accidental execution caused by hidden transformations.

### Pattern B: Progressive Friction by Risk
- Low-risk: lightweight acknowledgment.
- Medium-risk: explicit yes/no defaulting to no.
- High-risk: typed token with target context (`DELETE ~/Downloads`).

Rationale:
- Keeps low-risk flow efficient while defending against irreversible mistakes.
- Contextual token prevents accidental confirmation carryover.

### Pattern C: Mode-Visible Execution
- Persistent mode banner for every run (`SANDBOX MODE` or `LIVE MODE`).
- Sandbox output explicitly labeled as simulated prediction.
- Live mode output confirms real changes.

Rationale:
- Prevents confusion between preview output and real execution.
- Improves auditability and user confidence.

## Forbidden UX Behaviors
- One-key confirmation for high-risk deletions.
- Running any command before preview is shown.
- Ambiguous wording like "clean", "fix", or "optimize" for delete operations.
- Silent fallback from sandbox to live mode.

## Example Behavior for Required Prompt
Prompt:
```text
delete files larger than 1GB in downloads
```

Design requirement:
- Normalize `downloads` to `~/Downloads` only after explicit preview.
- Label risk as `HIGH`.
- In sandbox mode, show simulated deletion impact only.
- In live mode, require exact typed token:
```text
Type DELETE ~/Downloads to continue, or type cancel:
```
