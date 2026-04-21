import { NextResponse } from "next/server";

import { env } from "@/server/env";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    checks: {
      databaseUrlConfigured: Boolean(env.databaseUrl),
      appEncryptionKeyConfigured: env.encryptionKey.length >= 32,
      internalCronConfigured: Boolean(process.env.INTERNAL_CRON_SECRET),
      stravaConfigured: Boolean(env.strava.clientId && env.strava.clientSecret),
      stravaWebhookConfigured: Boolean(process.env.STRAVA_WEBHOOK_VERIFY_TOKEN),
      garminConfigured: Boolean(env.garmin.clientId && env.garmin.clientSecret && env.garmin.authorizeUrl && env.garmin.tokenUrl),
      garminWebhookConfigured: Boolean(process.env.GARMIN_WEBHOOK_SECRET),
      openAiConfigured: Boolean(env.openAiApiKey),
      emailConfigured: Boolean(env.email.resendApiKey),
    },
    timestamp: new Date().toISOString(),
  });
}
