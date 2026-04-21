import { generateMarathonPlan } from "@/server/plans/generator";

describe("generateMarathonPlan", () => {
  it("creates a week-by-week build", () => {
    const raceDate = new Date();
    raceDate.setDate(raceDate.getDate() + 84);

    const plan = generateMarathonPlan({
      marathonDate: raceDate.toISOString(),
      goalTime: "03:45",
      weeklyAvailability: 5,
      longRunDay: "Sunday",
      workoutDays: ["Tuesday", "Thursday", "Sunday"],
      aggressiveness: "balanced",
      injuryNotes: "Keep intensity progressive.",
    });

    expect(plan.weeks.length).toBeGreaterThanOrEqual(8);
    expect(plan.weeks[0]?.workouts.some((workout) => workout.type === "LONG_RUN")).toBe(true);
    expect(plan.goalTimeSeconds).toBe(3 * 3600 + 45 * 60);
  });
});
