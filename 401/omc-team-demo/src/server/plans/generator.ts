import type { GeneratedPlan, GeneratedWorkout, PlanPreferences } from "@/server/plans/schema";

const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function parseGoalTime(goalTime?: string) {
  if (!goalTime) {
    return null;
  }

  const [hours, minutes] = goalTime.split(":").map(Number);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) {
    return null;
  }

  return hours * 3600 + minutes * 60;
}

function startOfWeek(date: Date) {
  const clone = new Date(date);
  const day = clone.getDay();
  const diff = (day + 6) % 7;
  clone.setDate(clone.getDate() - diff);
  clone.setHours(0, 0, 0, 0);
  return clone;
}

function iso(date: Date) {
  return date.toISOString();
}

function buildWorkout(day: string, type: GeneratedWorkout["type"], description: string, distanceKm?: number, durationMinutes?: number, targetPace?: string): GeneratedWorkout {
  return {
    day,
    type,
    name: `${type.replace(/_/g, " ")} session`,
    description,
    distanceKm,
    durationMinutes,
    targetPace,
  };
}

export function generateMarathonPlan(input: PlanPreferences): GeneratedPlan {
  const marathonDate = new Date(input.marathonDate);
  const now = new Date();
  const totalWeeks = clamp(Math.ceil((marathonDate.getTime() - now.getTime()) / (7 * 24 * 60 * 60 * 1000)), 8, 24);
  const goalTimeSeconds = parseGoalTime(input.goalTime || undefined);
  const longRunDayIndex = days.indexOf(input.longRunDay);
  const preferredDays = new Set(
    (input.workoutDays.length ? input.workoutDays : days)
      .filter((day) => days.includes(day))
      .slice(0, input.weeklyAvailability),
  );
  preferredDays.add(input.longRunDay);
  const orderedPreferredDays = days.filter((day) => preferredDays.has(day) && day !== input.longRunDay);
  const tempoDay = orderedPreferredDays[0];
  const intervalDay = orderedPreferredDays[1];
  const easyDays = new Set(orderedPreferredDays.slice(2));
  const baseDistance = clamp(input.weeklyAvailability * 8, 24, 52);
  const peakDistance = clamp(baseDistance * 1.7, 42, 88);

  const weeks = Array.from({ length: totalWeeks }, (_, index) => {
    const weekNumber = index + 1;
    const startDate = new Date(startOfWeek(now).getTime() + index * 7 * 24 * 60 * 60 * 1000);
    const peakProgress = weekNumber / totalWeeks;
    const downWeek = weekNumber % 4 === 0;
    const targetDistanceKm = Math.round((downWeek ? 0.82 : 1) * (baseDistance + (peakDistance - baseDistance) * peakProgress));
    const longRunDistance = clamp(Math.round(targetDistanceKm * 0.34), 14, 32);
    const tempoDistance = clamp(Math.round(targetDistanceKm * 0.18), 6, 16);
    const intervalDuration = clamp(Math.round(targetDistanceKm * 1.2), 30, 75);
    const notes = downWeek
      ? "Recovery-focused week to absorb training and maintain consistency."
      : weekNumber === totalWeeks
        ? "Taper and sharpen. Reduce volume, keep some race-pace touch points."
        : "Progress volume gradually while preserving recovery quality.";

    const workouts: GeneratedWorkout[] = days.map((day, dayIndex) => {
      if (!preferredDays.has(day)) {
        return buildWorkout(day, input.weeklyAvailability >= 6 ? "CROSS_TRAIN" : "REST", input.weeklyAvailability >= 6 ? "Low-impact aerobic cross-training plus mobility." : "Rest, walk, and mobility work.");
      }

      if (dayIndex === longRunDayIndex) {
        return buildWorkout(day, "LONG_RUN", `Easy-to-steady long run. Keep the final 15 minutes controlled.`, longRunDistance, undefined, goalTimeSeconds ? "Marathon pace + 45-75 sec/km" : undefined);
      }

      if (day === tempoDay) {
        return buildWorkout(day, "TEMPO", "Tempo workout with warm-up and cool-down. Focus on lactate threshold rhythm.", tempoDistance, undefined, goalTimeSeconds ? "Marathon pace - 10-20 sec/km" : undefined);
      }

      if (day === intervalDay) {
        return buildWorkout(day, "INTERVALS", "Structured intervals with full recoveries. Keep form crisp, not forced.", undefined, intervalDuration, "5K-10K effort on work reps");
      }

      if (dayIndex === (longRunDayIndex + 1) % 7) {
        return buildWorkout(day, "RECOVERY", "Low-intensity recovery run or brisk aerobic cross-training.", clamp(Math.round(longRunDistance * 0.35), 5, 10));
      }

      if (easyDays.has(day) || (dayIndex === (longRunDayIndex + 3) % 7 && input.weeklyAvailability >= 5)) {
        return buildWorkout(day, "EASY", "Easy aerobic run. Relaxed breathing and conversational effort.", clamp(Math.round(longRunDistance * 0.5), 7, 14));
      }

      return buildWorkout(day, input.weeklyAvailability >= 6 ? "CROSS_TRAIN" : "REST", input.weeklyAvailability >= 6 ? "Low-impact aerobic cross-training plus mobility." : "Rest, walk, and mobility work.");
    });

    return {
      weekNumber,
      startDate: iso(startDate),
      targetDistanceKm,
      focus: downWeek ? "Absorb training" : weekNumber === totalWeeks ? "Taper + race prep" : weekNumber < totalWeeks / 3 ? "Aerobic base" : weekNumber < (totalWeeks * 2) / 3 ? "Strength + threshold" : "Specific marathon work",
      notes,
      workouts,
    };
  });

  return {
    title: `Marathon build toward ${marathonDate.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`,
    summary: `A ${totalWeeks}-week ${input.aggressiveness} progression with ${input.weeklyAvailability} training days per week and long runs on ${input.longRunDay}. ${input.injuryNotes ? `Constraint noted: ${input.injuryNotes}` : ""}`.trim(),
    goalTimeSeconds,
    marathonDate: marathonDate.toISOString(),
    weeks,
  };
}
