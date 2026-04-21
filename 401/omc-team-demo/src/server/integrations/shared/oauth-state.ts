import { createHmac } from "node:crypto";

import { env, requireEnv } from "@/server/env";

type OAuthStatePayload = {
  userId: string;
  provider: "strava" | "garmin";
  expiresAt: number;
};

function sign(payload: string) {
  return createHmac("sha256", requireEnv(env.oauthStateSecret, "OAUTH_STATE_SECRET must be set for provider auth state.")).update(payload).digest("hex");
}

export function createOAuthState(userId: string, provider: OAuthStatePayload["provider"]) {
  const payload: OAuthStatePayload = {
    userId,
    provider,
    expiresAt: Date.now() + 1000 * 60 * 10,
  };
  const json = JSON.stringify(payload);
  const base64 = Buffer.from(json).toString("base64url");
  return `${base64}.${sign(base64)}`;
}

export function readOAuthState(state: string, provider: OAuthStatePayload["provider"]) {
  const [payload, signature] = state.split(".");
  if (!payload || !signature || sign(payload) !== signature) {
    throw new Error("OAuth state validation failed.");
  }

  const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthStatePayload;
  if (parsed.provider !== provider || parsed.expiresAt < Date.now()) {
    throw new Error("OAuth state expired or mismatched.");
  }

  return parsed;
}
