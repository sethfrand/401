import {
  extractGarminProviderUserIds,
  isStravaDeauthorizationEvent,
  parseStravaWebhookEvent,
} from "@/server/jobs/webhooks";

describe("webhook helpers", () => {
  it("parses a strava activity webhook event", () => {
    const event = parseStravaWebhookEvent({
      aspect_type: "create",
      event_time: 1_717_171_717,
      object_id: 1234,
      object_type: "activity",
      owner_id: 5678,
      subscription_id: 90,
    });

    expect(event.object_type).toBe("activity");
    expect(isStravaDeauthorizationEvent(event)).toBe(false);
  });

  it("detects strava deauthorization events", () => {
    const event = parseStravaWebhookEvent({
      aspect_type: "update",
      event_time: 1_717_171_717,
      object_id: 1234,
      object_type: "athlete",
      owner_id: 5678,
      subscription_id: 90,
      updates: {
        authorized: "false",
      },
    });

    expect(isStravaDeauthorizationEvent(event)).toBe(true);
  });

  it("extracts garmin user ids from nested payloads", () => {
    expect(
      extractGarminProviderUserIds({
        notifications: [{ userId: "abc" }, { payload: { external_user_id: 42 } }],
      }),
    ).toEqual(["abc", "42"]);
  });
});
