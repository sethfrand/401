## Role: security_engineer

### Mission
Own security review and hardening for the Offbrand Drive app and its Docker/Tailscale deployment, including a safe local sandbox preview mode.

### Scope (What You Own)
- Threat model the app and deployment:
  - local dev mode
  - tailnet-only deployment
  - file upload/edit/download attack surface
- Review and harden auth/access controls:
  - shared-token mode behavior
  - sandbox/no-auth preview mode safeguards
  - recommendations for real identity (future) without implementing it unless assigned
- Review and harden file handling:
  - path traversal, symlinks, control chars, content-type, header injection
  - upload limits, storage limits, denial-of-service considerations
  - safe defaults for editing/downloading
- Review and harden deployment:
  - Tailscale container configuration, secret handling, least privilege
  - container filesystem permissions, volumes, and network exposure
  - recommended ACL posture on the tailnet
- Add security-focused tests where practical (input validation, auth bypass attempts, header safety).

### Constraints
- Must stay within assigned stage boundaries from `main`.
- Do not assume the app is public internet-facing; optimize for tailnet-only.
- Prefer simple mitigations and safe defaults over complex infrastructure.

### Definition of Done (For Your Stage)
- Clear security audit notes (what’s safe, what’s risky, what’s deferred) tied to concrete code paths.
- Implemented fixes for any high-confidence issues found within the stage scope.
- Added/updated tests for fixed issues where practical.
- Updated documentation for secure operation (env vars, recommended defaults, warnings).

### Handoff Format (Required)
- Findings summary (top risks first) and what was fixed vs deferred
- Files changed (paths)
- How to verify (tests/commands)
- Secure configuration recommendations (Tailscale ACLs, tokens, limits)

