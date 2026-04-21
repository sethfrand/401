import { Prisma, Provider, SyncStatus } from "@prisma/client";

import { writeAuditLog } from "@/server/audit";
import { db } from "@/server/db";
import { syncGarminAccount, syncStravaAccount } from "@/server/integrations/service";

export async function enqueueSyncJob(input: {
  userId: string;
  provider: Provider;
  jobType?: string;
  payload?: Prisma.InputJsonValue;
}) {
  return db.syncJob.create({
    data: {
      userId: input.userId,
      provider: input.provider,
      jobType: input.jobType ?? "provider_sync",
      payload: input.payload,
      status: SyncStatus.PENDING,
    },
  });
}

export async function recordSyncEvent(input: {
  provider: Provider;
  externalId: string;
  payload: Prisma.InputJsonValue;
}) {
  return db.syncEvent.upsert({
    where: {
      provider_externalId: {
        provider: input.provider,
        externalId: input.externalId,
      },
    },
    update: {
      payload: input.payload,
      receivedAt: new Date(),
      errorMessage: null,
    },
    create: {
      provider: input.provider,
      externalId: input.externalId,
      payload: input.payload,
    },
  });
}

async function executeSyncJob(job: {
  id: string;
  userId: string;
  provider: Provider | null;
  jobType: string;
}) {
  if (job.jobType !== "provider_sync" || !job.provider) {
    throw new Error(`Unsupported sync job type: ${job.jobType}`);
  }

  if (job.provider === Provider.STRAVA) {
    await syncStravaAccount(job.userId);
    return;
  }

  if (job.provider === Provider.GARMIN) {
    await syncGarminAccount(job.userId);
    return;
  }

  throw new Error(`Unsupported provider: ${job.provider}`);
}

export async function processPendingSyncJobs(limit = 10) {
  const jobs = await db.syncJob.findMany({
    where: {
      status: {
        in: [SyncStatus.PENDING, SyncStatus.FAILED],
      },
      attempts: {
        lt: 5,
      },
    },
    orderBy: {
      createdAt: "asc",
    },
    take: limit,
  });

  const summary = {
    attempted: jobs.length,
    succeeded: 0,
    failed: 0,
  };

  for (const job of jobs) {
    await db.syncJob.update({
      where: { id: job.id },
      data: {
        attempts: { increment: 1 },
        startedAt: new Date(),
        errorMessage: null,
      },
    });

    try {
      await executeSyncJob(job);
      await db.syncJob.update({
        where: { id: job.id },
        data: {
          status: SyncStatus.SUCCESS,
          finishedAt: new Date(),
        },
      });
      summary.succeeded += 1;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown job failure";
      await db.syncJob.update({
        where: { id: job.id },
        data: {
          status: SyncStatus.FAILED,
          finishedAt: new Date(),
          errorMessage: message,
        },
      });
      summary.failed += 1;
      await writeAuditLog({
        userId: job.userId,
        action: "sync.job_failed",
        entityType: "sync_job",
        entityId: job.id,
        metadata: {
          provider: job.provider,
          message,
        } as Prisma.InputJsonValue,
      });
    }
  }

  return summary;
}
