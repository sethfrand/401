import { RunnerDashboard } from "../types.js";
import { summarizeMiles } from "../providers/base.js";
import { ProviderRegistry } from "../providers/registry.js";
import { SessionState } from "../types.js";

export function buildDashboard(session: SessionState, providers: ProviderRegistry): RunnerDashboard {
  const snapshots = providers.getSnapshots(session);
  const connectedActivities = snapshots.flatMap((provider) => provider.activities);
  const sortedActivities = [...connectedActivities].sort((left, right) => right.startedAt.localeCompare(left.startedAt));
  const latestWorkout = sortedActivities[0];
  const weeklyMiles = summarizeMiles(connectedActivities);
  const recommendations = buildRecommendations(snapshots.length, snapshots.filter((provider) => provider.connected).length, latestWorkout);

  return {
    headline:
      sortedActivities.length > 0
        ? `Recent training synced from ${snapshots.filter((provider) => provider.connected).map((provider) => provider.displayName).join(" and ")}.`
        : "Connect your running accounts to build a single training view.",
    weeklyMiles,
    weeklyWorkouts: connectedActivities.length,
    latestWorkout,
    providers: snapshots,
    recommendations
  };
}

function buildRecommendations(
  totalProviders: number,
  connectedProviders: number,
  latestWorkout: RunnerDashboard["latestWorkout"]
): string[] {
  const recommendations: string[] = [];

  if (connectedProviders === 0) {
    recommendations.push("Start by connecting Strava or Garmin so the app can build your training summary.");
  }

  if (connectedProviders > 0 && connectedProviders < totalProviders) {
    recommendations.push("Connect the second provider to compare wearable and social training data in one place.");
  }

  if (latestWorkout && latestWorkout.distanceMiles >= 10) {
    recommendations.push("Your last session was a long effort. Consider a lighter recovery run next.");
  } else if (latestWorkout) {
    recommendations.push("You have recent training loaded. Use the next build to add calendar planning and goal tracking.");
  }

  if (recommendations.length === 0) {
    recommendations.push("Add more providers or goals to expand this dashboard beyond connection status.");
  }

  return recommendations;
}
