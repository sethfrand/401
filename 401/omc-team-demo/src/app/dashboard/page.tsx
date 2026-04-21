import { redirect } from "next/navigation";

import { MetricCard } from "@/components/dashboard/metric-card";
import { Shell } from "@/components/layout/shell";
import { formatDate, formatDistanceMeters, formatDurationSeconds } from "@/lib/utils";
import { getCurrentUser } from "@/server/auth/current-user";
import { getDashboardData } from "@/server/metrics/dashboard";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const dashboard = await getDashboardData(user.id);

  return (
    <Shell title="Dashboard" description="Unified training, health, and readiness metrics pulled into one athlete view.">
      <section className="grid metrics">
        <MetricCard label="Distance · 7 days" value={formatDistanceMeters(dashboard.kpis.distance7dMeters)} />
        <MetricCard label="Distance · 30 days" value={formatDistanceMeters(dashboard.kpis.distance30dMeters)} />
        <MetricCard label="Moving time · 7 days" value={formatDurationSeconds(dashboard.kpis.movingTime7dSeconds)} />
        <MetricCard label="Body battery" value={dashboard.kpis.latestBodyBattery ? `${dashboard.kpis.latestBodyBattery}` : "—"} helper="Latest Garmin readiness signal" />
        <MetricCard label="Sleep avg · 30d" value={dashboard.kpis.sleepAverageHours30d ? `${dashboard.kpis.sleepAverageHours30d.toFixed(1)} h` : "—"} />
        <MetricCard label="Resting HR avg · 30d" value={dashboard.kpis.restingHrAverage30d ? `${dashboard.kpis.restingHrAverage30d.toFixed(0)} bpm` : "—"} />
      </section>

      <section className="grid two">
        <article className="panel">
          <h2>Readiness and trend notes</h2>
          <div className="kpi-list">
            <div className="kpi-item">
              <strong>Latest sync coverage</strong>
              <p className="muted">{dashboard.providerAccounts.length === 0 ? "No providers connected yet." : `${dashboard.providerAccounts.length} provider connection(s) available.`}</p>
            </div>
            <div className="kpi-item">
              <strong>Current marathon target</strong>
              <p className="muted">{dashboard.runnerProfile?.marathonDate ? formatDate(dashboard.runnerProfile.marathonDate) : "No race date configured yet."}</p>
            </div>
            <div className="kpi-item">
              <strong>Latest long run</strong>
              <p className="muted">{formatDistanceMeters(dashboard.kpis.longestRun30dMeters)}</p>
            </div>
          </div>
        </article>

        <article className="panel">
          <h2>Recent activities</h2>
          <div className="activity-list">
            {dashboard.activities.length === 0 ? <p className="muted">Sync Garmin or Strava to populate your dashboard.</p> : null}
            {dashboard.activities.map((activity) => (
              <div className="activity-item" key={activity.id}>
                <strong>{activity.name ?? "Activity"}</strong>
                <p className="muted">{formatDate(activity.startAt)} · {formatDistanceMeters(activity.distanceMeters)} · {formatDurationSeconds(activity.movingTimeSeconds)}</p>
              </div>
            ))}
          </div>
        </article>
      </section>
    </Shell>
  );
}
