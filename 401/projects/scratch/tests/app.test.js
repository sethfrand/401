import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
const envBackup = { ...process.env };
afterEach(() => {
    vi.restoreAllMocks();
    process.env = { ...envBackup };
});
describe("createApp", () => {
    it("renders the runner dashboard", async () => {
        const app = createApp(vi.fn());
        const response = await request(app).get("/");
        expect(response.status).toBe(200);
        expect(response.text).toContain("Runner Hub");
        expect(response.text).toContain("Connect Strava");
        expect(response.text).toContain("Connect Garmin");
    });
    it("redirects when Strava is not configured", async () => {
        delete process.env.STRAVA_CLIENT_ID;
        delete process.env.STRAVA_CLIENT_SECRET;
        delete process.env.STRAVA_CALLBACK_URL;
        const app = createApp(vi.fn());
        const response = await request(app).get("/auth/strava/start");
        expect(response.status).toBe(302);
        expect(response.headers.location).toBe("/?error=strava_not_configured");
    });
    it("returns provider snapshots from the API route", async () => {
        const app = createApp(vi.fn());
        const response = await request(app).get("/api/providers");
        expect(response.status).toBe(200);
        expect(response.body.providers).toHaveLength(2);
    });
});
