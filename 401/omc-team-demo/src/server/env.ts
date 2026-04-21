const defaultAppUrl = process.env.APP_URL ?? "http://localhost:3000";

export const env = {
  appUrl: defaultAppUrl,
  databaseUrl: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/pacepilot?schema=public",
  sessionCookieName: process.env.SESSION_COOKIE_NAME ?? "pacepilot_session",
  sessionTtlDays: Number.parseInt(process.env.SESSION_TTL_DAYS ?? "30", 10),
  encryptionKey: process.env.APP_ENCRYPTION_KEY ?? "",
  oauthStateSecret: process.env.OAUTH_STATE_SECRET ?? "",
  openAiApiKey: process.env.OPENAI_API_KEY ?? "",
  openAiModel: process.env.OPENAI_MODEL ?? "gpt-5-mini",
  strava: {
    clientId: process.env.STRAVA_CLIENT_ID ?? "",
    clientSecret: process.env.STRAVA_CLIENT_SECRET ?? "",
    scopes: process.env.STRAVA_SCOPES ?? "read,activity:read_all,profile:read_all",
    authorizeUrl: "https://www.strava.com/oauth/authorize",
    tokenUrl: "https://www.strava.com/oauth/token",
    apiBaseUrl: "https://www.strava.com/api/v3",
  },
  garmin: {
    clientId: process.env.GARMIN_CLIENT_ID ?? "",
    clientSecret: process.env.GARMIN_CLIENT_SECRET ?? "",
    authorizeUrl: process.env.GARMIN_AUTHORIZE_URL ?? "",
    tokenUrl: process.env.GARMIN_TOKEN_URL ?? "",
    scopes: process.env.GARMIN_SCOPES ?? "",
    activityApiUrl: process.env.GARMIN_ACTIVITY_API_URL ?? "",
    healthApiUrl: process.env.GARMIN_HEALTH_API_URL ?? "",
    trainingApiUrl: process.env.GARMIN_TRAINING_API_URL ?? "",
  },
  email: {
    resendApiKey: process.env.RESEND_API_KEY ?? "",
    from: process.env.EMAIL_FROM ?? "coach@example.com",
  },
} as const;

export function appUrl(path = "/") {
  return new URL(path, env.appUrl).toString();
}

export function requireEnv(value: string, message: string) {
  if (!value) {
    throw new Error(message);
  }

  return value;
}
