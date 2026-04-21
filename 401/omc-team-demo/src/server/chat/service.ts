import { db } from "@/server/db";
import { env } from "@/server/env";
import { getDashboardData } from "@/server/metrics/dashboard";

function buildFallbackReply(message: string, summary: Awaited<ReturnType<typeof getDashboardData>>) {
  const lower = message.toLowerCase();
  const distance7dKm = (summary.kpis.distance7dMeters / 1000).toFixed(1);
  const sleepAverage = summary.kpis.sleepAverageHours30d?.toFixed(1) ?? "unknown";
  const bodyBattery = summary.kpis.latestBodyBattery ?? "unknown";
  const longestRunKm = summary.kpis.longestRun30dMeters ? (summary.kpis.longestRun30dMeters / 1000).toFixed(1) : "0.0";

  if (summary.activities.length === 0) {
    return {
      text: "I need activity data before I can coach accurately. Connect Garmin or Strava from Integrations, then sync recent workouts so I can ground your training advice.",
      provenance: ["No recent synced activities available"],
    };
  }

  if (lower.includes("why") || lower.includes("explain")) {
    return {
      text: `Over the last 7 days you logged ${distance7dKm} km, your longest run in the last 30 days is ${longestRunKm} km, your average sleep over the last month is ${sleepAverage} hours, and your latest body battery / readiness signal is ${bodyBattery}. If sessions have felt harder lately, the first place to look is whether mileage rose faster than sleep and recovery improved.`,
      provenance: ["7-day distance", "30-day longest run", "30-day sleep average", "latest readiness metric"],
    };
  }

  return {
    text: `Coaching view: keep your easy days truly easy, protect sleep, and let your long run anchor the week. Based on ${distance7dKm} km in the last 7 days and a recent long run of ${longestRunKm} km, the next priority is consistent aerobic volume with one quality session and one long run rather than stacking hard days together.`,
    provenance: ["7-day training load", "30-day long-run trend", "current recovery markers"],
  };
}

function extractOpenAiText(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const direct = Reflect.get(payload, "output_text");
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim();
  }

  const output = Reflect.get(payload, "output");
  if (!Array.isArray(output)) {
    return null;
  }

  const parts: string[] = [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = Reflect.get(item, "content");
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (!block || typeof block !== "object") continue;
      const text = Reflect.get(block, "text");
      if (typeof text === "string") {
        parts.push(text);
      }
    }
  }

  return parts.join("\n").trim() || null;
}

async function askOpenAi(input: { message: string; context: string }) {
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.openAiApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: env.openAiModel,
      input: [
        {
          role: "system",
          content: [
            {
              type: "input_text",
              text: [
                "You are PacePilot, a marathon training coach and data explainer.",
                "Use only the supplied runner data context.",
                "State what data window you relied on.",
                "Do not give medical diagnosis.",
                "If critical data is missing, say so clearly.",
              ].join(" "),
            },
          ],
        },
        {
          role: "user",
          content: [
            {
              type: "input_text",
              text: `${input.context}\n\nRunner message: ${input.message}`,
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new Error(`OpenAI request failed with ${response.status}`);
  }

  const payload = (await response.json()) as unknown;
  return extractOpenAiText(payload);
}

export async function generateChatReply(userId: string, message: string) {
  const summary = await getDashboardData(userId);
  const context = [
    `Recent 7-day distance: ${(summary.kpis.distance7dMeters / 1000).toFixed(1)} km`,
    `Recent 30-day distance: ${(summary.kpis.distance30dMeters / 1000).toFixed(1)} km`,
    `Latest body battery/readiness: ${summary.kpis.latestBodyBattery ?? "unknown"}`,
    `30-day sleep average (hours): ${summary.kpis.sleepAverageHours30d?.toFixed(1) ?? "unknown"}`,
    `Latest activity: ${summary.kpis.latestActivity?.name ?? "none"}`,
    `Runner profile available: ${summary.runnerProfile ? "yes" : "no"}`,
  ].join("\n");

  const fallback = buildFallbackReply(message, summary);
  let reply = fallback.text;
  if (env.openAiApiKey) {
    reply = (await askOpenAi({ message, context })) ?? fallback.text;
  }

  return {
    reply,
    provenance: fallback.provenance,
    summary,
  };
}

export async function saveChatExchange(input: { userId: string; threadId?: string; userMessage: string; assistantMessage: string; provenance: string[] }) {
  const existingThread = input.threadId
    ? await db.chatThread.findFirst({ where: { id: input.threadId, userId: input.userId } })
    : null;
  const activeThread =
    existingThread ??
    (await db.chatThread.create({
      data: {
        userId: input.userId,
        title: input.userMessage.slice(0, 80),
      },
    }));

  await db.chatMessage.createMany({
    data: [
      {
        threadId: activeThread.id,
        role: "USER",
        content: input.userMessage,
      },
      {
        threadId: activeThread.id,
        role: "ASSISTANT",
        content: input.assistantMessage,
        metadata: { provenance: input.provenance },
      },
    ],
  });

  return activeThread;
}
