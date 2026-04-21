function readRequired(name) {
    const value = process.env[name]?.trim();
    return value ? value : undefined;
}
export function loadConfig() {
    const appBaseUrl = readRequired("APP_BASE_URL") ?? "http://localhost:3000";
    const stravaClientId = readRequired("STRAVA_CLIENT_ID");
    const stravaClientSecret = readRequired("STRAVA_CLIENT_SECRET");
    const stravaCallbackUrl = readRequired("STRAVA_CALLBACK_URL");
    const stravaScopes = (process.env.STRAVA_SCOPES ?? "read,activity:read_all,profile:read_all")
        .split(",")
        .map((scope) => scope.trim())
        .filter(Boolean);
    const garminClientId = readRequired("GARMIN_CLIENT_ID");
    const garminClientSecret = readRequired("GARMIN_CLIENT_SECRET");
    const garminCallbackUrl = readRequired("GARMIN_CALLBACK_URL");
    const garminAuthorizeUrl = readRequired("GARMIN_AUTHORIZE_URL");
    const garminTokenUrl = readRequired("GARMIN_TOKEN_URL");
    return {
        appBaseUrl,
        strava: stravaClientId && stravaClientSecret && stravaCallbackUrl
            ? {
                clientId: stravaClientId,
                clientSecret: stravaClientSecret,
                callbackUrl: stravaCallbackUrl,
                scopes: stravaScopes
            }
            : undefined,
        garmin: garminClientId && garminClientSecret && garminCallbackUrl && garminAuthorizeUrl && garminTokenUrl
            ? {
                clientId: garminClientId,
                clientSecret: garminClientSecret,
                callbackUrl: garminCallbackUrl,
                authorizeUrl: garminAuthorizeUrl,
                tokenUrl: garminTokenUrl,
                scope: readRequired("GARMIN_SCOPE"),
                profileUrl: readRequired("GARMIN_PROFILE_URL"),
                activityUrl: readRequired("GARMIN_ACTIVITY_URL")
            }
            : undefined
    };
}
