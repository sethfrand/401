import { db } from "@/server/db";

const DAY_MS = 24 * 60 * 60 * 1000;

function average(values: number[]) {
  if (values.length === 0) {
    return null;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export async function getDashboardData(userId: string) {
  const now = new Date();
  const ninetyDaysAgo = new Date(now.getTime() - 90 * DAY_MS);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY_MS);

  const [activities, healthMetrics, providerAccounts, runnerProfile] = await Promise.all([
    db.activity.findMany({
      where: {
        userId,
        startAt: { gte: ninetyDaysAgo },
      },
      orderBy: { startAt: "desc" },
      take: 30,
    }),
    db.dailyHealthMetric.findMany({
      where: {
        userId,
        metricDate: { gte: thirtyDaysAgo },
      },
      orderBy: { metricDate: "desc" },
    }),
    db.providerAccount.findMany({ where: { userId } }),
    db.runnerProfile.findUnique({ where: { userId } }),
  ]);

  const inWindow = (days: number) => activities.filter((activity) => activity.startAt >= new Date(now.getTime() - days * DAY_MS));
  const totalDistance = (days: number) => inWindow(days).reduce((sum, activity) => sum + (activity.distanceMeters ?? 0), 0);
  const movingTime = (days: number) => inWindow(days).reduce((sum, activity) => sum + (activity.movingTimeSeconds ?? 0), 0);
  const longestRun = inWindow(30).reduce((best, activity) => {
    const distance = activity.distanceMeters ?? 0;
    return distance > (best.distanceMeters ?? 0) ? activity : best;
  }, activities[0] ?? null);

  const latestHealth = healthMetrics[0] ?? null;
  const sleepAverage = average(healthMetrics.map((metric) => (metric.sleepSeconds ?? 0) / 3600).filter(Boolean));
  const stressAverage = average(healthMetrics.map((metric) => metric.stressAverage ?? 0).filter(Boolean));
  const restingHrAverage = average(healthMetrics.map((metric) => metric.restingHeartRate ?? 0).filter(Boolean));

  return {
    providerAccounts,
    runnerProfile,
    activities,
    kpis: {
      distance7dMeters: totalDistance(7),
      distance30dMeters: totalDistance(30),
      distance90dMeters: totalDistance(90),
      movingTime7dSeconds: movingTime(7),
      latestBodyBattery: latestHealth?.bodyBatteryHigh ?? null,
      latestSleepSeconds: latestHealth?.sleepSeconds ?? null,
      sleepAverageHours30d: sleepAverage,
      stressAverage30d: stressAverage,
      restingHrAverage30d: restingHrAverage,
      longestRun30dMeters: longestRun?.distanceMeters ?? null,
      latestActivity: activities[0] ?? null,
    },
  };
}
