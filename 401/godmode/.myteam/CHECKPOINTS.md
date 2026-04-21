# Checkpoints

This file defines staged delegation checkpoints for the unified communications hub. Every handoff should reference a checkpoint label (C0–C3). No single role should be asked to "build everything".

## C0: Scope, Feasibility, and Architecture

Owners:
- `product-lead`: Define the user-visible MVP, success criteria, and a provider capability matrix for iMessage, WhatsApp, Facebook Messenger, Gmail, and Outlook.
- `integrations-auth`: Define auth/connect approach per provider, required scopes/permissions, and app-registration constraints.
- `platform-backend`: Propose backend architecture, normalized data model, ingestion patterns, and API contract outline.
- `privacy-security`: Produce a threat model and required controls, with ship/no-ship gates.
- `Lead_UI_UX_Designer`: Define the UX direction and core flows (connect, inbox, conversation, search, settings), including key states. Source-of-truth UI/UX department docs live in `.myteam/demo/Lead_UI_UX_Designer/`.

Exit criteria:
- Provider feasibility matrix is explicit about what is possible under policy/ToS constraints and what requires additional approvals.
- Architecture/API/data model direction is documented with clear boundaries between frontend, backend, and integrations.
- Security/privacy requirements and retention/deletion expectations are documented with testable controls.

## C1: Scaffolds and First Working Connectors

Owners:
- `platform-backend`: Scaffold backend service(s), database, and minimal APIs for accounts/conversations/messages.
- `integrations-auth`: Implement initial connect/disconnect flows for the most feasible providers (typically Gmail and Outlook first), including token storage/refresh.
- `web-frontend`: Implement the account connection hub UI and inbox shell with realistic states; wire to mocks or early APIs.
- `Lead_UI_UX_Designer`: Provide tokens/components guidance and review early UI for direction and state coverage. Source-of-truth UI/UX department docs live in `.myteam/demo/Lead_UI_UX_Designer/`.
- `privacy-security`: Review token storage and data handling approach against the C0 control checklist.

Exit criteria:
- At least one provider can be connected end-to-end with a stable token lifecycle.
- UI supports connect, disconnect, reconnect, plus loading/error/empty states.

## C2: Unified Inbox MVP Across Providers

Owners:
- `integrations-auth`: Expand auth coverage to additional providers where official APIs and policies allow; document constraints and required account types (consumer vs business).
- `platform-backend`: Implement ingestion/backfill and unified conversation/message normalization; implement search/pagination semantics.
- `web-frontend`: Implement unified inbox + conversation view + search/filter against real backend data and realtime/refresh patterns.
- `privacy-security`: Validate required controls are implemented and produce a ship/no-ship assessment for the MVP.

Exit criteria:
- The app provides a coherent unified inbox experience with consistent conversation/message semantics.
- Provider-specific limitations are surfaced clearly in the UI and documented.
- Security/privacy controls meet the C0 requirements for MVP release.

## C3: Provider Expansion, Hardening, and Polish

Owners:
- `product-lead`: Re-scope based on real-world provider constraints; update acceptance criteria and user-facing limitations.
- `integrations-auth`: Harden connectors (rate limits, retries, verification requirements) and add any remaining feasible providers.
- `platform-backend`: Operational hardening (idempotency, observability, connector health, backfills) and performance improvements.
- `web-frontend`: UX polish, performance tuning, full state coverage, and accessibility final pass.
- `Lead_UI_UX_Designer`: Final UX/design QA against direction and a11y expectations. Source-of-truth UI/UX department docs live in `.myteam/demo/Lead_UI_UX_Designer/`.
- `privacy-security`: Final review and signoff or explicit blocking issues.

Exit criteria:
- Connectors are resilient, observable, and policy-compliant.
- UI is complete across states and meets accessibility requirements.
- Privacy/security signoff is achieved for the intended release target.
