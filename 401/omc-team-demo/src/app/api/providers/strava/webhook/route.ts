import { Provider, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/server/db";
import { disconnectProvider } from "@/server/integrations/service";
import { enqueueSyncJob, recordSyncEvent } from "@/server/jobs/service";
import {
  isStravaDeauthorizationEvent,
  parseStravaWebhookEvent,
} from "@/server/jobs/webhooks";

function getVerifyToken() {
  return process.env.STRAVA_WEBHOOK_VERIFY_TOKEN ?? "";
}

export async function GET(request: NextRequest) {
  const mode = request.nextUrl.searchParams.get("hub.mode");
  const challenge = request.nextUrl.searchParams.get("hub.challenge");
  const verifyToken = request.nextUrl.searchParams.get("hub.verify_token");

  if (mode !== "subscribe" || !challenge || verifyToken !== getVerifyToken()) {
    return NextResponse.json({ error: "Invalid webhook verification request." }, { status: 400 });
  }

  return NextResponse.json({ "hub.challenge": challenge });
}

export async function POST(request: NextRequest) {
  const payload = await request.json();
  const event = parseStravaWebhookEvent(payload);
  const externalId = [
    event.subscription_id,
    event.event_time,
    event.object_type,
    event.object_id,
    event.aspect_type,
  ].join(":");

  await recordSyncEvent({
    provider: Provider.STRAVA,
    externalId,
    payload: payload as Prisma.InputJsonValue,
  });

  const account = await db.providerAccount.findFirst({
    where: {
      provider: Provider.STRAVA,
      providerUserId: String(event.owner_id),
    },
  });

  if (!account) {
    return NextResponse.json({ received: true, queued: false });
  }

  if (isStravaDeauthorizationEvent(event)) {
    await disconnectProvider(account.userId, Provider.STRAVA);
    return NextResponse.json({ received: true, queued: false, deauthorized: true });
  }

  await enqueueSyncJob({
    userId: account.userId,
    provider: Provider.STRAVA,
    payload: payload as Prisma.InputJsonValue,
  });

  return NextResponse.json({ received: true, queued: true });
}
