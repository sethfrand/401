# Contracts

This folder defines the **backend-to-frontend data contract** for the unified communications MVP.

Key goals:
- Provide a normalized domain model the UI can render today (with mock data).
- Encode provider reality: Gmail/Outlook are direct connectors; WhatsApp/Messenger are business-only; iMessage requires a bridge.
- Avoid fake parity. The UI should rely on `supportLevel` and `capabilities` rather than hardcoding assumptions.

## Provider Truth Table

- `gmail`: direct OAuth connector, `supportLevel=supported`
- `outlook`: direct OAuth connector (Microsoft Graph), `supportLevel=supported`
- `whatsapp`: business-only connector (Cloud API), `supportLevel=limited`
- `messenger`: business/Page connector, `supportLevel=limited`
- `imessage`: **bridge required**, `supportLevel=bridge`

## How To Use

Frontend can import:
- TypeScript types from [`contracts/index.ts`](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/contracts/index.ts)
- Provider definitions from [`contracts/providers.ts`](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/contracts/providers.ts)
- Mock dataset from [`data/mock-domain.json`](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/data/mock-domain.json)

## Notes For Real Connectors (Later)

These contracts are intentionally provider-agnostic. Real connector implementations should:
- upsert by `(connectorAccountId, providerMessageId)` for idempotency
- store tokens encrypted (owned by `integrations-auth`, enforced with `privacy-security`)
- never imply personal WhatsApp/Messenger inbox support without sanctioned APIs
- treat iMessage as `bridge` unless a signed local companion exists

