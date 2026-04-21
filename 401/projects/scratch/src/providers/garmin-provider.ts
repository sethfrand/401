import {
  ActivitySummary,
  ProviderCallbackParams,
  ProviderConfig,
  ProviderSnapshot,
  SessionState
} from "../types.js";
import {
  ProviderDefinition,
  assertOauthState,
  createOauthState,
  roundToSingleDecimal,
  upsertConnection
} from "./base.js";

interface GenericTokenResponse {
  access_token: string;
  refresh_token?: string;
}

export class GarminProvider implements ProviderDefinition {
  readonly name = "garmin" as const;
  readonly displayName = "Garmin";

  constructor(
    private readonly config: ProviderConfig["garmin"],
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config);
  }

  buildAuthorizationUrl(session: SessionState): string {
    if (!this.config) {
      throw new Error("Garmin is not configured");
    }

    const state = createOauthState(session, this.name);
    const url = new URL(this.config.authorizeUrl);
    url.searchParams.set("client_id", this.config.clientId);
    url.searchParams.set("redirect_uri", this.config.callbackUrl);
    url.searchParams.set("response_type", "code");
    if (this.config.scope) {
      url.searchParams.set("scope", this.config.scope);
    }
    url.searchParams.set("state", state);
    return url.toString();
  }

  async handleCallback(session: SessionState, params: ProviderCallbackParams): Promise<void> {
    if (!this.config) {
      throw new Error("Garmin is not configured");
    }

    assertOauthState(session, params.state, this.name);

    const tokenResponse = await this.fetchImpl(this.config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        code: params.code,
        redirect_uri: this.config.callbackUrl
      })
    });

    if (!tokenResponse.ok) {
      throw new Error("Unable to exchange Garmin OAuth code");
    }

    const tokenJson = (await tokenResponse.json()) as GenericTokenResponse;
    const profile = this.config.profileUrl ? await fetchJson(this.fetchImpl, this.config.profileUrl, tokenJson.access_token) : undefined;
    const activitiesJson = this.config.activityUrl
      ? await fetchJson(this.fetchImpl, this.config.activityUrl, tokenJson.access_token)
      : undefined;

    upsertConnection(session, this.name, {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token,
      connectedAt: new Date().toISOString(),
      profile: {
        displayName: resolveGarminName(profile),
        handle: resolveGarminHandle(profile)
      },
      activities: normalizeGarminActivities(activitiesJson),
      providerMessage: buildGarminMessage(Boolean(this.config.profileUrl || this.config.activityUrl))
    });
  }

  getSnapshot(session: SessionState): ProviderSnapshot {
    const connection = session.connections[this.name];
    return {
      provider: this.name,
      displayName: this.displayName,
      connected: Boolean(connection?.accessToken),
      configured: this.isConfigured(),
      profile: connection?.profile,
      activities: connection?.activities ?? [],
      message:
        connection?.providerMessage ??
        (this.isConfigured()
          ? "Garmin OAuth is ready. Add Garmin API resource URLs after program approval to sync profile and workouts."
          : "Configure Garmin Connect Developer Program credentials and endpoints to enable Garmin OAuth.")
    };
  }
}

async function fetchJson(fetchImpl: typeof fetch, url: string, accessToken: string): Promise<unknown> {
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (!response.ok) {
    throw new Error(`Unable to fetch Garmin resource: ${url}`);
  }

  return response.json();
}

function resolveGarminName(profile: unknown): string {
  if (!profile || typeof profile !== "object") {
    return "Garmin athlete";
  }

  const first = typeof (profile as Record<string, unknown>).firstName === "string" ? (profile as Record<string, string>).firstName : "";
  const last = typeof (profile as Record<string, unknown>).lastName === "string" ? (profile as Record<string, string>).lastName : "";
  return `${first} ${last}`.trim() || "Garmin athlete";
}

function resolveGarminHandle(profile: unknown): string | undefined {
  if (!profile || typeof profile !== "object") {
    return undefined;
  }

  const username = (profile as Record<string, unknown>).username;
  return typeof username === "string" ? username : undefined;
}

function normalizeGarminActivities(payload: unknown): ActivitySummary[] {
  if (!Array.isArray(payload)) {
    return [];
  }

  return payload
    .map((item, index) => {
      if (!item || typeof item !== "object") {
        return undefined;
      }

      const record = item as Record<string, unknown>;
      const distanceMeters = typeof record.distance === "number" ? record.distance : 0;
      const durationSeconds =
        typeof record.durationInSeconds === "number"
          ? record.durationInSeconds
          : typeof record.duration === "number"
            ? record.duration
            : 0;

      return {
        id: `garmin-${record.id ?? index}`,
        name: typeof record.name === "string" ? record.name : "Garmin workout",
        sport: typeof record.activityType === "string" ? record.activityType : "Workout",
        startedAt:
          typeof record.startTimeInSeconds === "number"
            ? new Date(record.startTimeInSeconds * 1000).toISOString()
            : typeof record.startTime === "string"
              ? record.startTime
              : new Date().toISOString(),
        distanceMiles: roundToSingleDecimal(distanceMeters / 1609.344),
        movingMinutes: Math.round(durationSeconds / 60)
      } satisfies ActivitySummary;
    })
    .filter((activity): activity is ActivitySummary => Boolean(activity));
}

function buildGarminMessage(canSyncData: boolean): string {
  return canSyncData
    ? "Connected to Garmin. Sync endpoints are configured and ready to pull workouts."
    : "Connected to Garmin OAuth. Add Garmin profile and activity endpoints to complete data sync.";
}
