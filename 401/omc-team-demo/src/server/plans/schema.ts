import { z } from "zod";

export const planPreferencesSchema = z.object({
  marathonDate: z.string().min(1),
  goalTime: z.string().regex(/^\d{2}:\d{2}$/).optional().or(z.literal("")),
  weeklyAvailability: z.coerce.number().min(3).max(7),
  longRunDay: z.enum(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]),
  workoutDays: z.array(z.string()).default([]),
  aggressiveness: z.enum(["conservative", "balanced", "ambitious"]),
  injuryNotes: z.string().max(500).optional(),
});

export type PlanPreferences = z.infer<typeof planPreferencesSchema>;

export type GeneratedWorkout = {
  day: string;
  type: string;
  name: string;
  description: string;
  distanceKm?: number;
  durationMinutes?: number;
  targetPace?: string;
};

export type GeneratedPlanWeek = {
  weekNumber: number;
  startDate: string;
  targetDistanceKm: number;
  focus: string;
  notes: string;
  workouts: GeneratedWorkout[];
};

export type GeneratedPlan = {
  title: string;
  summary: string;
  goalTimeSeconds: number | null;
  marathonDate: string;
  weeks: GeneratedPlanWeek[];
};
