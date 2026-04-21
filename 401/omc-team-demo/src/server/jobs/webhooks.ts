import { z } from "zod";

export const stravaWebhookEventSchema = z.object({
  aspect_type: z.string(),
  event_time: z.number(),
  object_id: z.number(),
  object_type: z.string(),
  owner_id: z.number(),
  subscription_id: z.number(),
  updates: z.record(z.string(), z.string()).optional(),
});

export type StravaWebhookEvent = z.infer<typeof stravaWebhookEventSchema>;

export function parseStravaWebhookEvent(payload: unknown) {
  return stravaWebhookEventSchema.parse(payload);
}

export function isStravaDeauthorizationEvent(event: StravaWebhookEvent) {
  return (
    event.object_type === "athlete" &&
    event.aspect_type === "update" &&
    event.updates?.authorized === "false"
  );
}

export function extractGarminProviderUserIds(payload: unknown): string[] {
  const candidates = new Set<string>();

  function visit(value: unknown) {
    if (!value) {
      return;
    }

    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }

    if (typeof value !== "object") {
      return;
    }

    const record = value as Record<string, unknown>;
    for (const key of ["userId", "user_id", "externalUserId", "external_user_id"]) {
      const providerUserId = record[key];
      if (typeof providerUserId === "string" || typeof providerUserId === "number") {
        candidates.add(String(providerUserId));
      }
    }

    Object.values(record).forEach(visit);
  }

  visit(payload);
  return [...candidates];
}
