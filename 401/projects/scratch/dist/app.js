import express from "express";
import { loadConfig } from "./env.js";
import { buildDashboard } from "./domain/dashboard.js";
import { ProviderRegistry } from "./providers/registry.js";
import { SessionStore } from "./session-store.js";
import { renderDashboardPage } from "./ui/page.js";
export function createApp(fetchImpl = fetch) {
    const app = express();
    const config = loadConfig();
    const providers = new ProviderRegistry(config, fetchImpl);
    const sessions = new SessionStore();
    app.get("/", (req, res) => {
        const session = sessions.getOrCreateSession(req, res);
        const dashboard = buildDashboard(session, providers);
        const alert = typeof req.query.error === "string" ? resolveAlert(req.query.error) : undefined;
        res.status(200).type("html").send(renderDashboardPage(dashboard, alert));
    });
    app.get("/api/providers", (req, res) => {
        const session = sessions.getOrCreateSession(req, res);
        res.json({
            providers: providers.getSnapshots(session)
        });
    });
    app.get("/auth/:provider/start", (req, res) => {
        const provider = readProvider(req.params.provider);
        if (!provider) {
            res.redirect("/?error=unknown_provider");
            return;
        }
        const session = sessions.getOrCreateSession(req, res);
        const definition = providers.get(provider);
        if (!definition.isConfigured()) {
            res.redirect(`/?error=${provider}_not_configured`);
            return;
        }
        const authorizationUrl = definition.buildAuthorizationUrl(session);
        res.redirect(authorizationUrl);
    });
    app.get("/auth/:provider/callback", async (req, res) => {
        const provider = readProvider(req.params.provider);
        if (!provider) {
            res.redirect("/?error=unknown_provider");
            return;
        }
        const code = typeof req.query.code === "string" ? req.query.code : undefined;
        const state = typeof req.query.state === "string" ? req.query.state : undefined;
        if (!code || !state) {
            res.redirect(`/?error=${provider}_missing_oauth_params`);
            return;
        }
        const session = sessions.getOrCreateSession(req, res);
        try {
            await providers.get(provider).handleCallback(session, { code, state });
            res.redirect("/");
        }
        catch (error) {
            res.redirect(`/?error=${provider}_oauth_failed`);
        }
    });
    app.use((_, res) => {
        res.status(404).json({
            error: "Not found"
        });
    });
    return app;
}
function readProvider(value) {
    return value === "strava" || value === "garmin" ? value : undefined;
}
function resolveAlert(code) {
    const alerts = {
        strava_not_configured: "Strava credentials are missing. Add them to your environment before starting OAuth.",
        garmin_not_configured: "Garmin is not configured yet. Add approved Garmin program credentials and endpoints to enable OAuth.",
        strava_missing_oauth_params: "Strava did not return the expected OAuth code and state values.",
        garmin_missing_oauth_params: "Garmin did not return the expected OAuth code and state values.",
        strava_oauth_failed: "Strava OAuth finished with an error. Check your callback URL and client credentials.",
        garmin_oauth_failed: "Garmin OAuth finished with an error. Verify your Garmin program credentials and configured endpoints.",
        unknown_provider: "That provider is not supported."
    };
    return alerts[code];
}
