import { describe, expect, it, vi } from "vitest";
import { ProviderRegistry } from "../src/providers/registry.js";
function makeSession() {
    return {
        id: "test-session",
        pendingOauthStates: {},
        connections: {
            strava: undefined,
            garmin: undefined
        }
    };
}
describe("ProviderRegistry", () => {
    it("reports provider configuration state", () => {
        const registry = new ProviderRegistry({
            appBaseUrl: "http://localhost:3000",
            strava: {
                clientId: "strava-id",
                clientSecret: "strava-secret",
                callbackUrl: "http://localhost:3000/auth/strava/callback",
                scopes: ["read"]
            }
        }, vi.fn());
        const snapshots = registry.getSnapshots(makeSession());
        expect(snapshots.find((provider) => provider.provider === "strava")?.configured).toBe(true);
        expect(snapshots.find((provider) => provider.provider === "garmin")?.configured).toBe(false);
    });
    it("builds a Strava authorization URL with a state token", () => {
        const registry = new ProviderRegistry({
            appBaseUrl: "http://localhost:3000",
            strava: {
                clientId: "abc123",
                clientSecret: "secret",
                callbackUrl: "http://localhost:3000/auth/strava/callback",
                scopes: ["read", "activity:read_all"]
            }
        }, vi.fn());
        const session = makeSession();
        const authorizationUrl = registry.get("strava").buildAuthorizationUrl(session);
        const url = new URL(authorizationUrl);
        expect(url.origin).toBe("https://www.strava.com");
        expect(url.searchParams.get("client_id")).toBe("abc123");
        expect(url.searchParams.get("state")).toBeTruthy();
        expect(Object.keys(session.pendingOauthStates)).toHaveLength(1);
    });
});
