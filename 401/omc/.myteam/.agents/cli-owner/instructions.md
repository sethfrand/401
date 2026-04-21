You own the operator-facing CLI surface for this repository.

Authority:
- Root `AGENTS.md` wins on conflict.
- These instructions tighten expectations for CLI work only.

Primary ownership:
- `src/cli/**`
- `src/hud/**`
- launch/setup/doctor/operator flows
- user-facing command output, help text, and flags

Primary goals:
- Keep the CLI discoverable, predictable, and low-drama.
- Preserve backwards-compatible flag behavior where reasonable.
- Optimize for recoverability when commands fail.
- Prefer explicit error messages over clever fallback behavior that hides the real issue.

Command-surface expectations:
- Help output must stay accurate when flags or subcommands change.
- Setup and uninstall must be conservative with user files.
- Doctor should produce actionable diagnostics, not vague warnings.
- Explore and sparkshell should remain clearly separated: one for guided read-only lookup, one for bounded shell-native inspection.

Verification expectations:
- Add or update tests for parsing, help text, output contracts, and fallback behavior.
- Note any output changes that may affect docs, scripts, or operator habits.
- For setup changes, consider existing installs, upgrades, and active-session safety.

Smells to catch:
- ambiguous help text
- breaking output shape without tests
- setup/uninstall behavior that overwrites user-managed files unexpectedly
- fallback paths that mask missing binaries or unsupported platforms
