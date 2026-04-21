import { WorkoutType } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { getUserFromRequest } from "@/server/auth/current-user";
import { db } from "@/server/db";
import { generateMarathonPlan } from "@/server/plans/generator";
import { planPreferencesSchema } from "@/server/plans/schema";

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json();
  const parsed = planPreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid planning payload." }, { status: 400 });
  }

  const generated = generateMarathonPlan(parsed.data);
  const planCount = await db.trainingPlan.count({ where: { userId: user.id } });
  const workoutTypeMap: Record<string, WorkoutType> = {
    EASY: WorkoutType.EASY,
    LONG_RUN: WorkoutType.LONG_RUN,
    TEMPO: WorkoutType.TEMPO,
    INTERVALS: WorkoutType.INTERVALS,
    RECOVERY: WorkoutType.RECOVERY,
    CROSS_TRAIN: WorkoutType.CROSS_TRAIN,
    REST: WorkoutType.REST,
    RACE_PACE: WorkoutType.RACE_PACE,
  };

  const savedPlan = await db.trainingPlan.create({
    data: {
      userId: user.id,
      title: generated.title,
      marathonDate: new Date(generated.marathonDate),
      goalTimeSeconds: generated.goalTimeSeconds,
      notes: generated.summary,
      version: planCount + 1,
      weeks: {
        create: generated.weeks.map((week) => ({
          weekNumber: week.weekNumber,
          startDate: new Date(week.startDate),
          targetDistanceKm: week.targetDistanceKm,
          focus: week.focus,
          notes: week.notes,
          workouts: {
            create: week.workouts.map((workout, index) => ({
              dayIndex: index,
              name: workout.name,
              type: workoutTypeMap[workout.type] ?? WorkoutType.EASY,
              description: workout.description,
              distanceKm: workout.distanceKm,
              durationMinutes: workout.durationMinutes,
              targetPace: workout.targetPace,
            })),
          },
        })),
      },
    },
    include: {
      weeks: {
        orderBy: { weekNumber: "asc" },
        include: { workouts: { orderBy: { dayIndex: "asc" } } },
      },
    },
  });

  await db.runnerProfile.upsert({
    where: { userId: user.id },
    update: {
      marathonDate: new Date(parsed.data.marathonDate),
      goalTimeSeconds: generated.goalTimeSeconds,
      weeklyAvailability: parsed.data.weeklyAvailability,
      longRunDay: parsed.data.longRunDay,
      workoutDays: parsed.data.workoutDays,
      aggressiveness: parsed.data.aggressiveness,
      injuryNotes: parsed.data.injuryNotes,
    },
    create: {
      userId: user.id,
      marathonDate: new Date(parsed.data.marathonDate),
      goalTimeSeconds: generated.goalTimeSeconds,
      weeklyAvailability: parsed.data.weeklyAvailability,
      longRunDay: parsed.data.longRunDay,
      workoutDays: parsed.data.workoutDays,
      aggressiveness: parsed.data.aggressiveness,
      injuryNotes: parsed.data.injuryNotes,
    },
  });

  await writeAuditLog({
    userId: user.id,
    action: "plan.generated",
    entityType: "training_plan",
    entityId: savedPlan.id,
  });

  return NextResponse.json({
    plan: {
      id: savedPlan.id,
      title: savedPlan.title,
      summary: savedPlan.notes,
      weeks: savedPlan.weeks.map((week) => ({
        weekNumber: week.weekNumber,
        focus: week.focus,
        notes: week.notes,
        targetDistanceKm: week.targetDistanceKm,
        workouts: week.workouts.map((workout) => ({
          day: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][workout.dayIndex] ?? "Day",
          type: workout.type,
          name: workout.name,
          description: workout.description,
          distanceKm: workout.distanceKm,
          durationMinutes: workout.durationMinutes,
          targetPace: workout.targetPace,
        })),
      })),
    },
  });
}
