import { randomUUID } from "node:crypto";
import {
  ActivitySummary,
  ProviderCallbackParams,
  ProviderName,
  ProviderSnapshot,
  SessionConnection,
  SessionState
} from "../types.js";

export interface ProviderDefinition {
  readonly name: ProviderName;
  readonly displayName: string;
  isConfigured(): boolean;
  buildAuthorizationUrl(session: SessionState): string;
  handleCallback(session: SessionState, params: ProviderCallbackParams): Promise<void>;
  getSnapshot(session: SessionState): ProviderSnapshot;
}

export function createOauthState(session: SessionState, provider: ProviderName): string {
  const state = randomUUID();
  session.pendingOauthStates[state] = provider;
  return state;
}

export function assertOauthState(session: SessionState, state: string, provider: ProviderName): void {
  const pendingProvider = session.pendingOauthStates[state];
  delete session.pendingOauthStates[state];

  if (pendingProvider !== provider) {
    throw new Error("Invalid OAuth state");
  }
}

export function upsertConnection(
  session: SessionState,
  provider: ProviderName,
  partial: Partial<SessionConnection>
): SessionConnection {
  const existing = session.connections[provider] ?? {
    provider,
    activities: []
  };

  const next: SessionConnection = {
    ...existing,
    ...partial,
    provider,
    activities: partial.activities ?? existing.activities ?? []
  };

  session.connections[provider] = next;
  return next;
}

export function summarizeMiles(activities: ActivitySummary[]): number {
  return roundToSingleDecimal(activities.reduce((sum, activity) => sum + activity.distanceMiles, 0));
}

export function summarizeMinutes(activities: ActivitySummary[]): number {
  return Math.round(activities.reduce((sum, activity) => sum + activity.movingMinutes, 0));
}

export function roundToSingleDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}
