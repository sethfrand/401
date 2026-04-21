# Natural Language Linux Terminal - UX Copy Deck (Stage 2)

## Voice and Tone
- Direct and explicit
- Safety-first wording
- No ambiguous verbs for destructive actions
- Prefer "delete permanently" over "clean up"

## Reusable Copy Blocks

### Intent Summary
```text
Intent: Delete files larger than 1 GB in ~/Downloads
```

### Plan Intro
```text
I generated a plan from your request. Review before running.
```

### Risk Labels
- `LOW`: `Read-only action. No files will be modified.`
- `MEDIUM`: `This action modifies files.`
- `HIGH`: `This action permanently deletes data.`
- `BLOCKED`: `This request is blocked by safety policy.`

### Confirmation Prompts
- Medium:
```text
Run this action now? (yes/No)
```
- High:
```text
Safety check: Permanent deletion ahead.
Type DELETE ~/Downloads to continue, or type cancel:
```

### Sandbox Copy
```text
SANDBOX MODE active. Commands are simulated; no destructive changes are applied.
```

### Completion Copy
- Success:
```text
Completed. 14 files deleted from ~/Downloads. Estimated space reclaimed: 2.8 GB.
```
- Sandbox success:
```text
Simulation complete. 14 files would be deleted from ~/Downloads (2.8 GB).
```
- Canceled:
```text
Action canceled. No changes were made.
```

## Example Conversation (Required Scenario)
User input:
```text
delete files larger than 1GB in downloads
```

CLI output (sandbox mode):
```text
Intent: Delete files larger than 1 GB in ~/Downloads

SANDBOX MODE active. Commands are simulated; no destructive changes are applied.

Planned command(s)
  find ~/Downloads -type f -size +1G -print
  find ~/Downloads -type f -size +1G -delete   [simulated]

Risk: HIGH - This action permanently deletes data.

Simulation complete. 14 files would be deleted from ~/Downloads (2.8 GB).
To run for real, enable live mode.
```

CLI output (live mode, confirmation required):
```text
Intent: Delete files larger than 1 GB in ~/Downloads

LIVE MODE: Commands may change your filesystem.

Planned command(s)
  find ~/Downloads -type f -size +1G -print
  find ~/Downloads -type f -size +1G -delete

Risk: HIGH - This action permanently deletes data.

Safety check: Permanent deletion ahead.
Type DELETE ~/Downloads to continue, or type cancel:
```
