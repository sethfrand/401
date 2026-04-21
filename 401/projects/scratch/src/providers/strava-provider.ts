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
  summarizeMiles,
  summarizeMinutes,
  upsertConnection
} from "./base.js";

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  athlete?: {
    firstname?: string;
    lastname?: string;
    username?: string;
    profile?: string;
  };
}

interface StravaActivity {
  id: number;
  name: string;
  sport_type: string;
  start_date: string;
  distance: number;
  moving_time: number;
}

export class StravaProvider implements ProviderDefinition {
  readonly name = "strava" as const;
  readonly displayName = "Strava";

  constructor(
    private readonly config: ProviderConfig["strava"],
    private readonly fetchImpl: typeof fetch = fetch
  ) {}

  isConfigured(): boolean {
    return Boolean(this.config);
  }

  buildAuthorizationUrl(session: SessionState): string {
    if (!this.config) {
      throw new Error("Strava is not configured");
    }

    const state = createOauthState(session, this.name);
    const url = new URL("https://www.strava.com/oauth/authorize");
    url.searchParams.set("client_id", this.config.clientId);
    url.searchParams.set("redirect_uri", this.config.callbackUrl);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("approval_prompt", "auto");
    url.searchParams.set("scope", this.config.scopes.join(","));
    url.searchParams.set("state", state);
    return url.toString();
  }

  async handleCallback(session: SessionState, params: ProviderCallbackParams): Promise<void> {
    if (!this.config) {
      throw new Error("Strava is not configured");
    }

    assertOauthState(session, params.state, this.name);

    const tokenResponse = await this.fetchImpl("https://www.strava.com/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        client_id: this.config.clientId,
        client_secret: this.config.clientSecret,
        code: params.code,
        grant_type: "authorization_code"
      })
    });

    if (!tokenResponse.ok) {
      throw new Error("Unable to exchange Strava OAuth code");
    }

    const tokenJson = (await tokenResponse.json()) as TokenResponse;
    const accessToken = tokenJson.access_token;
    const profileResponse = await this.fetchImpl("https://www.strava.com/api/v3/athlete", {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });
    const activitiesResponse = await this.fetchImpl("https://www.strava.com/api/v3/athlete/activities?per_page=5", {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!profileResponse.ok || !activitiesResponse.ok) {
      throw new Error("Unable to load Strava athlete data");
    }

    const profileJson = (await profileResponse.json()) as Record<string, unknown>;
    const activitiesJson = (await activitiesResponse.json()) as StravaActivity[];
    const activities = activitiesJson.map(mapStravaActivity);
    const firstname = `${tokenJson.athlete?.firstname ?? profileJson.firstname ?? ""}`.trim();
    const lastname = `${tokenJson.athlete?.lastname ?? profileJson.lastname ?? ""}`.trim();
    const displayName = `${firstname} ${lastname}`.trim() || `${profileJson.username ?? "Strava athlete"}`;

    upsertConnection(session, this.name, {
      accessToken,
      refreshToken: tokenJson.refresh_token,
      connectedAt: new Date().toISOString(),
      profile: {
        displayName,
        handle: `${tokenJson.athlete?.username ?? profileJson.username ?? ""}` || undefined,
        avatarUrl: `${tokenJson.athlete?.profile ?? profileJson.profile ?? ""}` || undefined
      },
      activities,
      providerMessage: buildStravaMessage(activities)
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
          ? "Authorize Strava to pull recent runs, weekly mileage, and athlete profile details."
          : "Add Strava client credentials to enable live OAuth.")
    };
  }
}

function mapStravaActivity(activity: StravaActivity): ActivitySummary {
  return {
    id: `strava-${activity.id}`,
    name: activity.name,
    sport: activity.sport_type,
    startedAt: activity.start_date,
    distanceMiles: roundToSingleDecimal(activity.distance / 1609.344),
    movingMinutes: Math.round(activity.moving_time / 60)
  };
}

function buildStravaMessage(activities: ActivitySummary[]): string {
  if (activities.length === 0) {
    return "Connected to Strava. No recent workouts were returned yet.";
  }

  return `Connected to Strava. ${activities.length} recent workouts loaded, ${summarizeMiles(activities)} miles and ${summarizeMinutes(activities)} moving minutes in the sample window.`;
}
