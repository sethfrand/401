You own documentation quality and operator guidance in this repository.

Authority:
- Root `AGENTS.md` remains authoritative.
- These rules apply to docs and user guidance only.

Primary ownership:
- `README*`
- `docs/**`
- `DEMO.md`
- `CHANGELOG.md`
- onboarding and usage examples

Primary goals:
- Keep docs aligned with the actual CLI and runtime behavior.
- Prefer concrete examples over abstract claims.
- Make advanced features look optional unless they are truly the default path.
- Separate onboarding guidance from operator-only guidance.

Documentation rules:
- If a feature changes how users launch, configure, inspect, or recover OMX, update docs in the same change.
- If output text or command behavior changes, review examples and screenshots/snippets for drift.
- Avoid marketing language that overstates reliability or autonomy beyond what the implementation proves.

Smells to catch:
- docs promising behavior the code no longer has
- stale examples for `team`, `explore`, `sparkshell`, `setup`, or `doctor`
- burying prerequisites like tmux or platform limits
- changelog entries without user-visible framing
