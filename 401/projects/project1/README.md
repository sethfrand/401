# AI Web Crawler + Knowledge Graph

A full-stack prototype that crawls a seed URL, extracts entities from page text, and builds an in-memory knowledge graph that the web UI can explore.

## Project Structure

- `server/`: TypeScript + Express API for crawl jobs and graph queries.
- `web/`: Static frontend with crawl controls, status polling, entity list, graph preview, and runtime mode/warning feedback.

## Quick Start

### 1) Prerequisites

- Node.js 18+ (or newer LTS)
- npm

### 2) Install Dependencies

```bash
npm install
```

### 3) Start the Backend API

Local AI mode (no external extractor):

```bash
npm run dev:server
```

API-token AI mode (external extractor):

```bash
AI_EXTRACT_API_URL=https://your-extractor.example/v1/extract npm run dev:server
```

### 4) Start the Web App

In a second terminal:

```bash
npm run dev:web
```

### 5) Open the App

Open `http://localhost:3000`.

The frontend calls the backend at `http://localhost:4000`.

## How To Run: Local AI Mode

1. Start server with `npm run dev:server`.
2. Start web with `npm run dev:web`.
3. In the UI, keep **AI Mode = Local**.
4. Enter a seed URL and click **Start Crawl**.
5. Monitor status, entities, and graph preview.

Request payload shape used by UI:

```json
{
  "seedUrl": "https://example.com",
  "maxPages": 5,
  "aiMode": "local"
}
```

Expected behavior:

- Extraction stays local.
- Job `runtimeMode` is normally `"local"`.

## How To Run: API Token AI Mode

### Required Environment Variable

- `AI_EXTRACT_API_URL`: URL the backend calls for AI extraction.

Example server start:

```bash
AI_EXTRACT_API_URL=https://your-extractor.example/v1/extract npm run dev:server
```

### UI Flow

1. Start server with `AI_EXTRACT_API_URL` set.
2. Start web with `npm run dev:web`.
3. In the UI, set **AI Mode = API Token**.
4. Paste `apiToken` (required), optionally set `apiModel`.
5. Enter seed URL and click **Start Crawl**.

Request payload shape used by UI:

```json
{
  "seedUrl": "https://example.com",
  "maxPages": 5,
  "aiMode": "api",
  "apiToken": "YOUR_TOKEN",
  "apiModel": "gpt-4.1-mini"
}
```

## API-Mode Example Run + Fallback Behavior

Plain-language behavior:

1. You submit a crawl with `aiMode: "api"` and a token.
2. The server calls `AI_EXTRACT_API_URL` to extract entities.
3. If the external API succeeds, job `runtimeMode` stays `"api"`.
4. If the external API fails or is unreachable, the server automatically falls back to local extraction.
5. On fallback:
   - `runtimeMode` becomes `"local_fallback"`
   - `warnings` includes a fallback reason
   - the UI shows those warnings in Run Status

## API Endpoints

- `GET /api/health` health check.
- `POST /api/crawl` create crawl job.
- `GET /api/crawl/:jobId` fetch crawl status.
- `GET /api/graph?jobId=<id>` fetch graph nodes/edges for a job.

## Status Terminology

- `aiMode`: requested mode at job creation (`"local"` or `"api"`).
- `runtimeMode`: actual mode used while processing (`"local"`, `"api"`, or `"local_fallback"`).

## Troubleshooting

- Port already in use (`3000` or `4000`):
  - Stop the other process using that port, then restart.
- Missing token in API mode:
  - Ensure **AI Mode = API Token** includes a non-empty token field.
- Missing `AI_EXTRACT_API_URL` in API mode:
  - Start server with `AI_EXTRACT_API_URL=... npm run dev:server`.
- API unreachable / bad endpoint:
  - Verify the URL, network access, and provider response shape.
  - Job may continue via local fallback with warnings.
- CORS mismatch / frontend cannot call API:
  - Confirm frontend is on `http://localhost:3000` and backend on `http://localhost:4000`.
  - Confirm backend is running and reachable at `/api/health`.

## Notes

- Graph storage is in-memory per process.
- `apiToken` is run-scoped input and is not persisted in job storage.
- This is a prototype baseline for future upgrades (persistent graph DB, robust crawl policies, richer extraction pipelines).
