export type ProviderName = "strava" | "garmin";

export interface ConnectedProfile {
  displayName: string;
  handle?: string;
  avatarUrl?: string;
}

export interface ActivitySummary {
  id: string;
  name: string;
  sport: string;
  startedAt: string;
  distanceMiles: number;
  movingMinutes: number;
}

export interface ProviderSnapshot {
  provider: ProviderName;
  displayName: string;
  connected: boolean;
  configured: boolean;
  profile?: ConnectedProfile;
  activities: ActivitySummary[];
  message: string;
}

export interface RunnerDashboard {
  headline: string;
  weeklyMiles: number;
  weeklyWorkouts: number;
  latestWorkout?: ActivitySummary;
  providers: ProviderSnapshot[];
  recommendations: string[];
}

export interface SessionConnection {
  provider: ProviderName;
  accessToken?: string;
  refreshToken?: string;
  profile?: ConnectedProfile;
  activities: ActivitySummary[];
  connectedAt?: string;
  providerMessage?: string;
}

export interface SessionState {
  id: string;
  pendingOauthStates: Record<string, ProviderName>;
  connections: Record<ProviderName, SessionConnection | undefined>;
}

export interface ProviderConfig {
  appBaseUrl: string;
  strava?: {
    clientId: string;
    clientSecret: string;
    callbackUrl: string;
    scopes: string[];
  };
  garmin?: {
    clientId: string;
    clientSecret: string;
    callbackUrl: string;
    authorizeUrl: string;
    tokenUrl: string;
    scope?: string;
    profileUrl?: string;
    activityUrl?: string;
  };
}

export interface ProviderCallbackParams {
  code: string;
  state: string;
}
