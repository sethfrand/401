import { randomUUID } from "node:crypto";

import { Provider, SyncStatus } from "@prisma/client";

import { writeAuditLog } from "@/server/audit";
import { decryptSecret, encryptSecret } from "@/server/crypto";
import { db } from "@/server/db";
import { appUrl, env, requireEnv } from "@/server/env";
import { createOAuthState, readOAuthState } from "@/server/integrations/shared/oauth-state";

function normalizeNumber(value: unknown) {
  return typeof value === "number" ? value : value ? Number(value) : undefined;
}

function parseDate(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const normalizedValue = typeof value === "number" && value < 1_000_000_000_000 ? value * 1000 : value;
  const date = new Date(normalizedValue);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function getStravaAuthUrl(userId: string) {
  requireEnv(env.strava.clientId, "STRAVA_CLIENT_ID must be configured.");
  const params = new URLSearchParams({
    client_id: env.strava.clientId,
    redirect_uri: appUrl("/api/providers/strava/callback"),
    response_type: "code",
    approval_prompt: "force",
    scope: env.strava.scopes,
    state: createOAuthState(userId, "strava"),
  });
  return `${env.strava.authorizeUrl}?${params.toString()}`;
}

export function getGarminAuthUrl(userId: string) {
  requireEnv(env.garmin.clientId, "GARMIN_CLIENT_ID must be configured.");
  requireEnv(env.garmin.authorizeUrl, "GARMIN_AUTHORIZE_URL must be configured.");

  const params = new URLSearchParams({
    client_id: env.garmin.clientId,
    redirect_uri: appUrl("/api/providers/garmin/callback"),
    response_type: "code",
    scope: env.garmin.scopes,
    state: createOAuthState(userId, "garmin"),
  });
  return `${env.garmin.authorizeUrl}?${params.toString()}`;
}

async function exchangeStravaCode(code: string) {
  const response = await fetch(env.strava.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: requireEnv(env.strava.clientId, "STRAVA_CLIENT_ID must be configured."),
      client_secret: requireEnv(env.strava.clientSecret, "STRAVA_CLIENT_SECRET must be configured."),
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!response.ok) {
    throw new Error(`Strava token exchange failed with ${response.status}`);
  }

  return response.json() as Promise<{
    access_token: string;
    refresh_token?: string;
    expires_at?: number;
    athlete?: { id?: number; username?: string; firstname?: string; lastname?: string };
    scope?: string;
  }>;
}

async function exchangeGarminCode(code: string) {
  const response = await fetch(requireEnv(env.garmin.tokenUrl, "GARMIN_TOKEN_URL must be configured."), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: requireEnv(env.garmin.clientId, "GARMIN_CLIENT_ID must be configured."),
      client_secret: requireEnv(env.garmin.clientSecret, "GARMIN_CLIENT_SECRET must be configured."),
      redirect_uri: appUrl("/api/providers/garmin/callback"),
    }),
  });

  if (!response.ok) {
    throw new Error(`Garmin token exchange failed with ${response.status}`);
  }

  return response.json() as Promise<{
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    user_id?: string;
    scope?: string;
  }>;
}

async function upsertProviderAccount(input: {
  userId: string;
  provider: Provider;
  providerUserId?: string;
  username?: string;
  displayName?: string;
  accessToken: string;
  refreshToken?: string;
  accessTokenExpiresAt?: Date;
  scope?: string;
  metadata?: Record<string, unknown>;
}) {
  return db.providerAccount.upsert({
    where: {
      userId_provider: {
        userId: input.userId,
        provider: input.provider,
      },
    },
    update: {
      providerUserId: input.providerUserId,
      username: input.username,
      displayName: input.displayName,
      accessTokenEncrypted: encryptSecret(input.accessToken),
      refreshTokenEncrypted: input.refreshToken ? encryptSecret(input.refreshToken) : null,
      accessTokenExpiresAt: input.accessTokenExpiresAt,
      scope: input.scope,
      metadata: input.metadata as never,
      lastSyncError: null,
    },
    create: {
      userId: input.userId,
      provider: input.provider,
      providerUserId: input.providerUserId,
      username: input.username,
      displayName: input.displayName,
      accessTokenEncrypted: encryptSecret(input.accessToken),
      refreshTokenEncrypted: input.refreshToken ? encryptSecret(input.refreshToken) : null,
      accessTokenExpiresAt: input.accessTokenExpiresAt,
      scope: input.scope,
      metadata: input.metadata as never,
    },
  });
}

async function refreshProviderAccount(accountId: string) {
  const account = await db.providerAccount.findUnique({ where: { id: accountId } });
  if (!account || !account.refreshTokenEncrypted) {
    return account;
  }

  if (!account.accessTokenExpiresAt || account.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
    return account;
  }

  if (account.provider === Provider.STRAVA) {
    const response = await fetch(env.strava.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: requireEnv(env.strava.clientId, "STRAVA_CLIENT_ID must be configured."),
        client_secret: requireEnv(env.strava.clientSecret, "STRAVA_CLIENT_SECRET must be configured."),
        grant_type: "refresh_token",
        refresh_token: decryptSecret(account.refreshTokenEncrypted),
      }),
    });
    if (!response.ok) {
      throw new Error(`Strava token refresh failed with ${response.status}`);
    }
    const payload = (await response.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_at?: number;
    };
    return db.providerAccount.update({
      where: { id: accountId },
      data: {
        accessTokenEncrypted: encryptSecret(payload.access_token),
        refreshTokenEncrypted: payload.refresh_token ? encryptSecret(payload.refresh_token) : account.refreshTokenEncrypted,
        accessTokenExpiresAt: payload.expires_at ? new Date(payload.expires_at * 1000) : account.accessTokenExpiresAt,
      },
    });
  }

  const response = await fetch(requireEnv(env.garmin.tokenUrl, "GARMIN_TOKEN_URL must be configured."), {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: decryptSecret(account.refreshTokenEncrypted),
      client_id: requireEnv(env.garmin.clientId, "GARMIN_CLIENT_ID must be configured."),
      client_secret: requireEnv(env.garmin.clientSecret, "GARMIN_CLIENT_SECRET must be configured."),
    }),
  });
  if (!response.ok) {
    throw new Error(`Garmin token refresh failed with ${response.status}`);
  }
  const payload = (await response.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
  };
  return db.providerAccount.update({
    where: { id: accountId },
    data: {
      accessTokenEncrypted: encryptSecret(payload.access_token),
      refreshTokenEncrypted: payload.refresh_token ? encryptSecret(payload.refresh_token) : account.refreshTokenEncrypted,
      accessTokenExpiresAt: payload.expires_in ? new Date(Date.now() + payload.expires_in * 1000) : account.accessTokenExpiresAt,
    },
  });
}

export async function handleStravaCallback(query: URLSearchParams) {
  const code = query.get("code");
  const state = query.get("state");
  if (!code || !state) {
    throw new Error("Missing Strava callback parameters.");
  }

  const parsedState = readOAuthState(state, "strava");
  const tokenPayload = await exchangeStravaCode(code);
  const athlete = tokenPayload.athlete;

  const account = await upsertProviderAccount({
    userId: parsedState.userId,
    provider: Provider.STRAVA,
    providerUserId: athlete?.id ? String(athlete.id) : undefined,
    username: athlete?.username,
    displayName: [athlete?.firstname, athlete?.lastname].filter(Boolean).join(" ") || athlete?.username,
    accessToken: tokenPayload.access_token,
    refreshToken: tokenPayload.refresh_token,
    accessTokenExpiresAt: tokenPayload.expires_at ? new Date(tokenPayload.expires_at * 1000) : undefined,
    scope: tokenPayload.scope,
    metadata: athlete ? ({ athlete } as Record<string, unknown>) : undefined,
  });

  await writeAuditLog({
    userId: parsedState.userId,
    action: "provider.connect",
    entityType: "provider_account",
    entityId: account.id,
    metadata: { provider: "STRAVA" },
  });

  return account;
}

export async function handleGarminCallback(query: URLSearchParams) {
  const code = query.get("code");
  const state = query.get("state");
  if (!code || !state) {
    throw new Error("Missing Garmin callback parameters.");
  }

  const parsedState = readOAuthState(state, "garmin");
  const tokenPayload = await exchangeGarminCode(code);

  const account = await upsertProviderAccount({
    userId: parsedState.userId,
    provider: Provider.GARMIN,
    providerUserId: tokenPayload.user_id,
    accessToken: tokenPayload.access_token,
    refreshToken: tokenPayload.refresh_token,
    accessTokenExpiresAt: tokenPayload.expires_in ? new Date(Date.now() + tokenPayload.expires_in * 1000) : undefined,
    scope: tokenPayload.scope,
  });

  await writeAuditLog({
    userId: parsedState.userId,
    action: "provider.connect",
    entityType: "provider_account",
    entityId: account.id,
    metadata: { provider: "GARMIN" },
  });

  return account;
}

async function fetchStravaJson(accountId: string, path: string) {
  const account = await refreshProviderAccount(accountId);
  if (!account) {
    throw new Error("Strava account not found.");
  }

  const response = await fetch(`${env.strava.apiBaseUrl}${path}`, {
    headers: {
      Authorization: `Bearer ${decryptSecret(account.accessTokenEncrypted)}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Strava fetch failed with ${response.status}`);
  }

  return response.json() as Promise<unknown>;
}

async function setSyncOutcome(accountId: string, status: SyncStatus, error?: string) {
  await db.providerAccount.update({
    where: { id: accountId },
    data: {
      lastSyncedAt: status === SyncStatus.SUCCESS ? new Date() : undefined,
      lastSyncStatus: status,
      lastSyncError: error ?? null,
    },
  });
}

export async function syncStravaAccount(userId: string) {
  const account = await db.providerAccount.findUnique({
    where: { userId_provider: { userId, provider: Provider.STRAVA } },
  });
  if (!account) {
    throw new Error("Connect Strava before syncing.");
  }

  try {
    const athlete = (await fetchStravaJson(account.id, "/athlete")) as Record<string, unknown>;
    const activities = (await fetchStravaJson(account.id, "/athlete/activities?per_page=30")) as Array<Record<string, unknown>>;

    await Promise.all(
      activities.map((activity) =>
        db.activity.upsert({
          where: {
            provider_externalId: {
              provider: Provider.STRAVA,
              externalId: String(activity.id),
            },
          },
          update: {
            name: String(activity.name ?? "Run"),
            startAt: parseDate(activity.start_date) ?? new Date(),
            distanceMeters: normalizeNumber(activity.distance),
            movingTimeSeconds: normalizeNumber(activity.moving_time),
            elapsedTimeSeconds: normalizeNumber(activity.elapsed_time),
            elevationGainMeters: normalizeNumber(activity.total_elevation_gain),
            averageHeartRate: normalizeNumber(activity.average_heartrate),
            maxHeartRate: normalizeNumber(activity.max_heartrate),
            calories: normalizeNumber(activity.calories),
            raw: activity as never,
          },
          create: {
            userId,
            provider: Provider.STRAVA,
            externalId: String(activity.id),
            name: String(activity.name ?? "Run"),
            startAt: parseDate(activity.start_date) ?? new Date(),
            distanceMeters: normalizeNumber(activity.distance),
            movingTimeSeconds: normalizeNumber(activity.moving_time),
            elapsedTimeSeconds: normalizeNumber(activity.elapsed_time),
            elevationGainMeters: normalizeNumber(activity.total_elevation_gain),
            averageHeartRate: normalizeNumber(activity.average_heartrate),
            maxHeartRate: normalizeNumber(activity.max_heartrate),
            calories: normalizeNumber(activity.calories),
            raw: activity as never,
          },
        }),
      ),
    );

    await db.providerAccount.update({
      where: { id: account.id },
      data: {
        metadata: athlete as never,
      },
    });
    await setSyncOutcome(account.id, SyncStatus.SUCCESS);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Strava sync failed.";
    await setSyncOutcome(account.id, SyncStatus.FAILED, message);
    throw error;
  }
}

function getArrayPayload(payload: unknown) {
  if (Array.isArray(payload)) {
    return payload;
  }

  if (payload && typeof payload === "object") {
    for (const key of ["items", "activities", "activityDetails", "dailies", "dailySummaries"]) {
      const value = Reflect.get(payload, key);
      if (Array.isArray(value)) {
        return value;
      }
    }
  }

  return [] as Array<Record<string, unknown>>;
}

export async function syncGarminAccount(userId: string) {
  const account = await db.providerAccount.findUnique({
    where: { userId_provider: { userId, provider: Provider.GARMIN } },
  });
  if (!account) {
    throw new Error("Connect Garmin before syncing.");
  }

  try {
    const currentAccount = await refreshProviderAccount(account.id);
    if (!currentAccount) {
      throw new Error("Garmin account not found.");
    }
    if (!env.garmin.activityApiUrl && !env.garmin.healthApiUrl) {
      throw new Error("Garmin activity or health API URLs must be configured before syncing.");
    }
    const token = decryptSecret(currentAccount.accessTokenEncrypted);
    const [activityPayload, healthPayload] = await Promise.all([
      env.garmin.activityApiUrl
        ? fetch(env.garmin.activityApiUrl, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((res) => {
            if (!res.ok) throw new Error(`Garmin activity sync failed with ${res.status}`);
            return res.json();
          })
        : Promise.resolve([]),
      env.garmin.healthApiUrl
        ? fetch(env.garmin.healthApiUrl, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }).then((res) => {
            if (!res.ok) throw new Error(`Garmin health sync failed with ${res.status}`);
            return res.json();
          })
        : Promise.resolve([]),
    ]);

    const activities = getArrayPayload(activityPayload);
    const healthEntries = getArrayPayload(healthPayload);

    await Promise.all(
      activities.map((activity) => {
        const externalId = String(activity.activityId ?? activity.summaryId ?? randomUUID());
        return db.activity.upsert({
          where: {
            provider_externalId: {
              provider: Provider.GARMIN,
              externalId,
            },
          },
          update: {
            name: String(activity.activityName ?? activity.name ?? "Garmin Activity"),
            startAt: parseDate(activity.startTimeInSeconds ?? activity.startTimeLocal ?? activity.startTimeGmt) ?? new Date(),
            distanceMeters: normalizeNumber(activity.distanceInMeters ?? activity.distance),
            movingTimeSeconds: normalizeNumber(activity.durationInSeconds ?? activity.duration),
            elapsedTimeSeconds: normalizeNumber(activity.elapsedDurationInSeconds),
            elevationGainMeters: normalizeNumber(activity.elevationGainInMeters ?? activity.elevationGain),
            averageHeartRate: normalizeNumber(activity.averageHR ?? activity.averageHeartRate),
            maxHeartRate: normalizeNumber(activity.maxHR ?? activity.maxHeartRate),
            calories: normalizeNumber(activity.activeKilocalories ?? activity.calories),
            raw: activity as never,
          },
          create: {
            userId,
            provider: Provider.GARMIN,
            externalId,
            name: String(activity.activityName ?? activity.name ?? "Garmin Activity"),
            startAt: parseDate(activity.startTimeInSeconds ?? activity.startTimeLocal ?? activity.startTimeGmt) ?? new Date(),
            distanceMeters: normalizeNumber(activity.distanceInMeters ?? activity.distance),
            movingTimeSeconds: normalizeNumber(activity.durationInSeconds ?? activity.duration),
            elapsedTimeSeconds: normalizeNumber(activity.elapsedDurationInSeconds),
            elevationGainMeters: normalizeNumber(activity.elevationGainInMeters ?? activity.elevationGain),
            averageHeartRate: normalizeNumber(activity.averageHR ?? activity.averageHeartRate),
            maxHeartRate: normalizeNumber(activity.maxHR ?? activity.maxHeartRate),
            calories: normalizeNumber(activity.activeKilocalories ?? activity.calories),
            raw: activity as never,
          },
        });
      }),
    );

    await Promise.all(
      healthEntries.map((entry) =>
        db.dailyHealthMetric.upsert({
          where: {
            userId_provider_metricDate: {
              userId,
              provider: Provider.GARMIN,
              metricDate: parseDate(entry.calendarDate ?? entry.date) ?? new Date(),
            },
          },
          update: {
            restingHeartRate: normalizeNumber(entry.restingHeartRate),
            sleepSeconds: normalizeNumber(entry.sleepTimeSeconds ?? entry.sleepDuration),
            stressAverage: normalizeNumber(entry.averageStressLevel ?? entry.stressAverage),
            bodyBatteryHigh: normalizeNumber(entry.bodyBatteryHighestValue),
            bodyBatteryLow: normalizeNumber(entry.bodyBatteryLowestValue),
            respirationAverage: normalizeNumber(entry.averageRespiration),
            pulseOxAverage: normalizeNumber(entry.averageSpo2),
            raw: entry as never,
          },
          create: {
            userId,
            provider: Provider.GARMIN,
            metricDate: parseDate(entry.calendarDate ?? entry.date) ?? new Date(),
            restingHeartRate: normalizeNumber(entry.restingHeartRate),
            sleepSeconds: normalizeNumber(entry.sleepTimeSeconds ?? entry.sleepDuration),
            stressAverage: normalizeNumber(entry.averageStressLevel ?? entry.stressAverage),
            bodyBatteryHigh: normalizeNumber(entry.bodyBatteryHighestValue),
            bodyBatteryLow: normalizeNumber(entry.bodyBatteryLowestValue),
            respirationAverage: normalizeNumber(entry.averageRespiration),
            pulseOxAverage: normalizeNumber(entry.averageSpo2),
            raw: entry as never,
          },
        }),
      ),
    );

    await setSyncOutcome(account.id, SyncStatus.SUCCESS);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Garmin sync failed.";
    await setSyncOutcome(account.id, SyncStatus.FAILED, message);
    throw error;
  }
}

export async function disconnectProvider(userId: string, provider: Provider) {
  await db.providerAccount.deleteMany({
    where: { userId, provider },
  });

  await writeAuditLog({
    userId,
    action: "provider.disconnect",
    entityType: "provider_account",
    metadata: { provider },
  });
}
