# PacePilot

Production-oriented Next.js web app scaffold for marathon runners.

## Included foundations
- local email/password auth with verification + reset flows
- Garmin + Strava OAuth connection routes
- background sync job queue + internal processing endpoint
- Strava + Garmin webhook ingestion routes
- unified dashboard shell for training and health metrics
- AI coach/data explainer route with deterministic fallback + optional OpenAI integration
- marathon plan generator with persistence, versioning, and plan acceptance
- Prisma/PostgreSQL schema + initial SQL migration
- Docker + docker-compose deployment scaffolding
- build, lint, typecheck, and unit tests

## Run locally without Docker
1. Copy `.env.example` to `.env`
2. Set the required values:
   - `DATABASE_URL`
   - `APP_ENCRYPTION_KEY` (32+ chars)
   - `OAUTH_STATE_SECRET`
   - `INTERNAL_CRON_SECRET`
3. Add optional provider/AI/email credentials as needed:
   - Strava client id/secret + webhook verify token
   - Garmin OAuth/API URLs + webhook secret
   - `OPENAI_API_KEY`
   - `RESEND_API_KEY`
4. Install dependencies:
   - `npm install`
5. Generate Prisma client:
   - `npm run prisma:generate`
6. Apply the migration to your database:
   - `npm run prisma:migrate:deploy`
7. Start the app:
   - `npm run dev`
8. Open:
   - `http://localhost:3000`

## Run locally with Docker
1. Copy `.env.example` to `.env`
2. Set `APP_ENCRYPTION_KEY`, `OAUTH_STATE_SECRET`, and `INTERNAL_CRON_SECRET`
3. Start everything:
   - `docker compose up --build`
4. Open:
   - `http://localhost:3000`

## Verification
- `npx tsc --noEmit`
- `npm test`
- `npm run lint`
- `DATABASE_URL=... npm run build`

## Health check
- `GET /api/health`

## Background sync processing
- Internal processing endpoint:
  - `POST /api/internal/jobs/process`
- Required header:
  - `x-internal-cron-secret: <INTERNAL_CRON_SECRET>`
- Local manual processor:
  - `npm run jobs:process`

## Webhooks
- Strava webhook endpoint:
  - `GET/POST /api/providers/strava/webhook`
- Garmin webhook endpoint:
  - `POST /api/providers/garmin/webhook`

## Suggested production setup
- deploy the Next.js app with a PostgreSQL database
- set a scheduler/cron to call `/api/internal/jobs/process`
- register the Strava webhook callback with `/api/providers/strava/webhook`
- point Garmin push notifications at `/api/providers/garmin/webhook`
- keep `APP_URL` set to the public base URL of the deployed app
