import { randomUUID } from "node:crypto";
export function createOauthState(session, provider) {
    const state = randomUUID();
    session.pendingOauthStates[state] = provider;
    return state;
}
export function assertOauthState(session, state, provider) {
    const pendingProvider = session.pendingOauthStates[state];
    delete session.pendingOauthStates[state];
    if (pendingProvider !== provider) {
        throw new Error("Invalid OAuth state");
    }
}
export function upsertConnection(session, provider, partial) {
    const existing = session.connections[provider] ?? {
        provider,
        activities: []
    };
    const next = {
        ...existing,
        ...partial,
        provider,
        activities: partial.activities ?? existing.activities ?? []
    };
    session.connections[provider] = next;
    return next;
}
export function summarizeMiles(activities) {
    return roundToSingleDecimal(activities.reduce((sum, activity) => sum + activity.distanceMiles, 0));
}
export function summarizeMinutes(activities) {
    return Math.round(activities.reduce((sum, activity) => sum + activity.movingMinutes, 0));
}
export function roundToSingleDecimal(value) {
    return Math.round(value * 10) / 10;
}
