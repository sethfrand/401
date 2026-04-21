import { randomUUID } from "node:crypto";

import { Provider, Prisma } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { db } from "@/server/db";
import { enqueueSyncJob, recordSyncEvent } from "@/server/jobs/service";
import { extractGarminProviderUserIds } from "@/server/jobs/webhooks";

function isAuthorized(request: NextRequest) {
  const secret = process.env.GARMIN_WEBHOOK_SECRET ?? "";
  if (!secret) {
    return false;
  }

  return request.headers.get("x-garmin-webhook-secret") === secret;
}

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const payload = await request.json();
  const externalId = request.headers.get("x-request-id") ?? randomUUID();

  await recordSyncEvent({
    provider: Provider.GARMIN,
    externalId,
    payload: payload as Prisma.InputJsonValue,
  });

  const providerUserIds = extractGarminProviderUserIds(payload);
  if (providerUserIds.length === 0) {
    return NextResponse.json({ received: true, queuedJobs: 0 });
  }

  const accounts = await db.providerAccount.findMany({
    where: {
      provider: Provider.GARMIN,
      providerUserId: {
        in: providerUserIds,
      },
    },
  });

  await Promise.all(
    accounts.map((account) =>
      enqueueSyncJob({
        userId: account.userId,
        provider: Provider.GARMIN,
        payload: payload as Prisma.InputJsonValue,
      }),
    ),
  );

  return NextResponse.json({ received: true, queuedJobs: accounts.length });
}
