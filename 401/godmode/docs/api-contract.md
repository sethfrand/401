# API Contract (C2 Local API)

In C2, `server.js` serves `/api/*` locally (no external services). Responses are shaped to match the
current frontend’s expectations in `data-client.js`/`app.js` (simple arrays, UI-friendly fields).

## Connector Accounts

- `GET /api/connectors`\n  Returns `ConnectorView[]` (one per provider), including `rawCapabilities`, `supportLevel`, `requirementNote`, and `syncState`.
- `POST /api/connectors/:provider/start`\n  Starts a **mock** connect flow and updates runtime state in `data/runtime-domain.json`.\n  - Gmail/Outlook: marks as `connected`.\n  - WhatsApp/Messenger: treated as **business connect** by default (marks `pending`).\n  - iMessage: remains bridge-gated unless `{"bridgePaired": true}` is provided.
- `POST /api/connectors/:id/disconnect`\n  Disconnects (mock) and updates runtime state.

## Inbox

- `GET /api/conversations?cursor=&q=&connectorAccountId=&provider=&limit=`\n  Returns `ConversationView[]`. Pagination cursor is also echoed as `X-Next-Cursor`.
- `GET /api/conversations/:id/messages?cursor=&limit=`\n  Returns `MessageView[]`. Pagination cursor is also echoed as `X-Next-Cursor`.
- `POST /api/conversations/:id/messages`\n  Creates an outbound message if connector is `connected` and `send=true` for that connector.

## Search

- `GET /api/search/messages?q=&provider=&connectorAccountId=&cursor=&limit=`\n  Returns a simple list of message hits with `conversationId`, `provider`, `messageId`, `at`, and `snippet`.

## Activity / Health

- `GET /api/activity`\n  Returns `ActivityEvent[]` (persisted in `data/runtime-activity.json`).
- `GET /api/health`\n  Returns `{ ok: true, now }`.

## Debug

Debug endpoints are localhost-only and **disabled by default**. Enable with `ENABLE_DEBUG=1`.

- `GET /api/debug/domain`\n  Returns a full dataset snapshot for local debugging.
