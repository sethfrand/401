import { assertOauthState, createOauthState, roundToSingleDecimal, summarizeMiles, summarizeMinutes, upsertConnection } from "./base.js";
export class StravaProvider {
    config;
    fetchImpl;
    name = "strava";
    displayName = "Strava";
    constructor(config, fetchImpl = fetch) {
        this.config = config;
        this.fetchImpl = fetchImpl;
    }
    isConfigured() {
        return Boolean(this.config);
    }
    buildAuthorizationUrl(session) {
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
    async handleCallback(session, params) {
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
        const tokenJson = (await tokenResponse.json());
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
        const profileJson = (await profileResponse.json());
        const activitiesJson = (await activitiesResponse.json());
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
    getSnapshot(session) {
        const connection = session.connections[this.name];
        return {
            provider: this.name,
            displayName: this.displayName,
            connected: Boolean(connection?.accessToken),
            configured: this.isConfigured(),
            profile: connection?.profile,
            activities: connection?.activities ?? [],
            message: connection?.providerMessage ??
                (this.isConfigured()
                    ? "Authorize Strava to pull recent runs, weekly mileage, and athlete profile details."
                    : "Add Strava client credentials to enable live OAuth.")
        };
    }
}
function mapStravaActivity(activity) {
    return {
        id: `strava-${activity.id}`,
        name: activity.name,
        sport: activity.sport_type,
        startedAt: activity.start_date,
        distanceMiles: roundToSingleDecimal(activity.distance / 1609.344),
        movingMinutes: Math.round(activity.moving_time / 60)
    };
}
function buildStravaMessage(activities) {
    if (activities.length === 0) {
        return "Connected to Strava. No recent workouts were returned yet.";
    }
    return `Connected to Strava. ${activities.length} recent workouts loaded, ${summarizeMiles(activities)} miles and ${summarizeMinutes(activities)} moving minutes in the sample window.`;
}
