# Backend Architecture (C1 Scaffold)

This repo started near-empty. For C1, backend work focuses on **contracts + mock data** that let the frontend ship an honest UI shell without live integrations.

## Core Idea

The UI is **capability-driven**.

- Every connected source is a `ConnectorAccount`.
- Each account has `supportLevel` and `capabilities`.
- Providers with hard constraints are modeled explicitly:
  - Gmail/Outlook: direct OAuth connectors (`supported`)
  - WhatsApp/Messenger: business/Page connectors (`limited`)
  - iMessage: bridge-required (`bridge`), not a web OAuth connector

## Components (When We Implement Real Backend)

Not implemented in C1, but this is the intended split:

- API server: user auth, connector lifecycle endpoints, inbox/search endpoints.
- Worker: initial sync, incremental sync, webhook ingestion, backfill, retries.
- Postgres: system of record for normalized entities.
- Redis (optional): job queues, rate limiting, realtime fanout.
- Object storage (optional): attachment storage with malware scanning.

## Connector Mechanics (Future)

All connector implementations should be idempotent:
- upsert messages by `(connectorAccountId, providerMessageId)`
- treat webhooks as hints, reconcile with cursor-based pulls where possible
- implement backoff and rate-limit aware scheduling

## Files Of Record

- Contracts: [`contracts/`](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/contracts/README.md)
- Mock dataset: [`data/mock-domain.json`](/Users/sethfrandsen/Desktop/school/Winter-2026/401/godmode/data/mock-domain.json)

