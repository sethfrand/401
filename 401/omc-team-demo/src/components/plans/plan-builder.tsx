"use client";

import { useMemo, useState } from "react";

type Workout = {
  day: string;
  type: string;
  name: string;
  description: string;
  distanceKm?: number;
  durationMinutes?: number;
  targetPace?: string;
};

type PlanWeek = {
  weekNumber: number;
  focus: string;
  notes: string;
  targetDistanceKm: number;
  workouts: Workout[];
};

type PlanPayload = {
  id: string;
  title: string;
  summary: string;
  weeks: PlanWeek[];
};

export function PlanBuilder({
  initialPlan,
  initialProfile,
}: {
  initialPlan?: PlanPayload;
  initialProfile?: {
    marathonDate?: string;
    weeklyAvailability?: number;
    longRunDay?: string;
    aggressiveness?: string;
    injuryNotes?: string;
  };
}) {
  const [plan, setPlan] = useState<PlanPayload | undefined>(initialPlan);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const defaults = useMemo(
    () => ({
      marathonDate: initialProfile?.marathonDate?.slice(0, 10) ?? "",
      goalTime: "",
      weeklyAvailability: initialProfile?.weeklyAvailability ?? 5,
      longRunDay: initialProfile?.longRunDay ?? "Sunday",
      aggressiveness: initialProfile?.aggressiveness ?? "balanced",
      injuryNotes: initialProfile?.injuryNotes ?? "",
    }),
    [initialProfile],
  );

  async function onSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    setStatus(null);

    const workoutDays = ["Tuesday", "Thursday", "Saturday", "Sunday"].filter((day) =>
      formData.getAll("workoutDays").includes(day),
    );

    const response = await fetch("/api/plans/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        marathonDate: String(formData.get("marathonDate") || ""),
        goalTime: String(formData.get("goalTime") || ""),
        weeklyAvailability: Number(formData.get("weeklyAvailability") || 5),
        longRunDay: String(formData.get("longRunDay") || "Sunday"),
        aggressiveness: String(formData.get("aggressiveness") || "balanced"),
        injuryNotes: String(formData.get("injuryNotes") || ""),
        workoutDays,
      }),
    });

    const data = (await response.json()) as { error?: string; plan?: PlanPayload };
    if (!response.ok || !data.plan) {
      setError(data.error ?? "Unable to generate plan.");
      setLoading(false);
      return;
    }

    setPlan(data.plan);
    setLoading(false);
  }

  async function acceptPlan() {
    if (!plan) {
      return;
    }

    const response = await fetch("/api/plans/accept", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ planId: plan.id }),
    });
    const data = (await response.json()) as { error?: string; message?: string };
    if (!response.ok) {
      setError(data.error ?? "Unable to accept this plan.");
      return;
    }

    setStatus(data.message ?? "Plan accepted.");
  }

  return (
    <div className="grid two">
      <section className="panel">
        <form action={onSubmit}>
          <label>
            Marathon date
            <input defaultValue={defaults.marathonDate} name="marathonDate" required type="date" />
          </label>
          <label>
            Goal time (HH:MM)
            <input defaultValue={defaults.goalTime} name="goalTime" placeholder="03:45" />
          </label>
          <label>
            Weekly availability (days)
            <input defaultValue={defaults.weeklyAvailability} max={7} min={3} name="weeklyAvailability" type="number" />
          </label>
          <label>
            Long run day
            <select defaultValue={defaults.longRunDay} name="longRunDay">
              {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((day) => (
                <option key={day} value={day}>
                  {day}
                </option>
              ))}
            </select>
          </label>
          <label>
            Aggressiveness
            <select defaultValue={defaults.aggressiveness} name="aggressiveness">
              <option value="conservative">Conservative</option>
              <option value="balanced">Balanced</option>
              <option value="ambitious">Ambitious</option>
            </select>
          </label>
          <label>
            Injury notes / constraints
            <textarea defaultValue={defaults.injuryNotes} name="injuryNotes" />
          </label>
          <fieldset className="panel">
            <legend>Preferred workout days</legend>
            {["Tuesday", "Thursday", "Saturday", "Sunday"].map((day) => (
              <label key={day} style={{ gridTemplateColumns: "auto 1fr", alignItems: "center" }}>
                <input defaultChecked name="workoutDays" type="checkbox" value={day} />
                <span>{day}</span>
              </label>
            ))}
          </fieldset>
          <button className="button" disabled={loading} type="submit">
            {loading ? "Generating..." : "Generate plan"}
          </button>
        </form>
        {error ? <p className="error-note">{error}</p> : null}
      </section>

      <section className="panel">
        {!plan ? <p className="muted">Generate a plan to see your week-by-week marathon build.</p> : null}
        {plan ? (
          <div className="plan-week-list">
            <article className="week-card">
              <h2>{plan.title}</h2>
              <p className="muted">{plan.summary}</p>
              <div className="button-row">
                <button className="button-secondary" onClick={acceptPlan} type="button">
                  Accept this plan
                </button>
              </div>
            </article>
            {plan.weeks.map((week) => (
              <article className="week-card" key={week.weekNumber}>
                <h3>
                  Week {week.weekNumber} · {week.focus}
                </h3>
                <p className="muted">
                  Target volume: {week.targetDistanceKm} km · {week.notes}
                </p>
                <ul>
                  {week.workouts.map((workout) => (
                    <li key={`${week.weekNumber}-${workout.day}-${workout.type}`}>
                      <strong>
                        {workout.day}: {workout.type.replace(/_/g, " ")}
                      </strong>{" "}
                      — {workout.description}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ) : null}
        {status ? <p className="inline-note">{status}</p> : null}
      </section>
    </div>
  );
}
