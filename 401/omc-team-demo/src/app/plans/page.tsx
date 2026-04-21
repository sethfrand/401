import { redirect } from "next/navigation";

import { Shell } from "@/components/layout/shell";
import { PlanBuilder } from "@/components/plans/plan-builder";
import { getCurrentUser } from "@/server/auth/current-user";
import { db } from "@/server/db";

export default async function PlansPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const [profile, latestPlan] = await Promise.all([
    db.runnerProfile.findUnique({ where: { userId: user.id } }),
    db.trainingPlan.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        weeks: {
          orderBy: { weekNumber: "asc" },
          include: { workouts: { orderBy: { dayIndex: "asc" } } },
        },
      },
    }),
  ]);

  return (
    <Shell title="Marathon planning" description="Generate a structured race build and adjust it to your schedule and recovery constraints.">
      <PlanBuilder
        initialPlan={
          latestPlan
            ? {
                id: latestPlan.id,
                title: latestPlan.title,
                summary: latestPlan.notes ?? "Latest generated plan",
                weeks: latestPlan.weeks.map((week) => ({
                  weekNumber: week.weekNumber,
                  focus: week.focus,
                  notes: week.notes ?? "",
                  targetDistanceKm: week.targetDistanceKm ?? 0,
                  workouts: week.workouts.map((workout) => ({
                    day: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][workout.dayIndex] ?? "Day",
                    type: workout.type,
                    name: workout.name,
                    description: workout.description,
                    distanceKm: workout.distanceKm ?? undefined,
                    durationMinutes: workout.durationMinutes ?? undefined,
                    targetPace: workout.targetPace ?? undefined,
                  })),
                })),
              }
            : undefined
        }
        initialProfile={
          profile
            ? {
                marathonDate: profile.marathonDate?.toISOString(),
                weeklyAvailability: profile.weeklyAvailability,
                longRunDay: profile.longRunDay,
                aggressiveness: profile.aggressiveness,
                injuryNotes: profile.injuryNotes ?? undefined,
              }
            : undefined
        }
      />
    </Shell>
  );
}
