import { randomUUID } from "node:crypto";
import { parse, serialize } from "cookie";
export class SessionStore {
    sessions = new Map();
    cookieName;
    constructor(cookieName = process.env.SESSION_COOKIE_NAME ?? "runner-hub-session") {
        this.cookieName = cookieName;
    }
    getOrCreateSession(req, res) {
        const cookies = parse(req.headers.cookie ?? "");
        const existingId = cookies[this.cookieName];
        const existingSession = existingId ? this.sessions.get(existingId) : undefined;
        if (existingSession) {
            return existingSession;
        }
        const session = {
            id: randomUUID(),
            pendingOauthStates: {},
            connections: {
                strava: undefined,
                garmin: undefined
            }
        };
        this.sessions.set(session.id, session);
        res.setHeader("Set-Cookie", serialize(this.cookieName, session.id, {
            httpOnly: true,
            sameSite: "lax",
            path: "/",
            secure: false,
            maxAge: 60 * 60 * 24 * 14
        }));
        return session;
    }
}
