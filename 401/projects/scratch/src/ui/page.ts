import { RunnerDashboard } from "../types.js";
import { appStyles } from "./styles.js";

export function renderDashboardPage(dashboard: RunnerDashboard, alert?: string): string {
  return `<!DOCTYPE html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>Runner Hub</title>
      <style>${appStyles()}</style>
    </head>
    <body>
      <main class="shell">
        <section class="hero">
          <div class="eyebrow">Runner Hub</div>
          <h1>One place for every run, device, and training pulse.</h1>
          <p class="hero-copy">
            Connect Strava and Garmin, pull your recent training into one dashboard, and turn scattered activity data into a runner-first control center.
          </p>
          <div class="actions">
            <a class="btn btn-primary" href="/auth/strava/start">Connect Strava</a>
            <a class="btn btn-secondary" href="/auth/garmin/start">Connect Garmin</a>
          </div>
          ${alert ? `<div class="notice">${escapeHtml(alert)}</div>` : ""}
        </section>
        <section class="grid">
          <div class="stack">
            <article class="card">
              <h2>${escapeHtml(dashboard.headline)}</h2>
              <p class="meta">This MVP focuses on connection health, recent activity sync, and a lightweight training summary that can grow into planning, goals, and recovery features.</p>
              <div class="stats">
                <div class="stat">
                  <strong>${dashboard.weeklyMiles}</strong>
                  <span class="meta">Sample-window miles</span>
                </div>
                <div class="stat">
                  <strong>${dashboard.weeklyWorkouts}</strong>
                  <span class="meta">Recent workouts loaded</span>
                </div>
              </div>
              ${
                dashboard.latestWorkout
                  ? `<div class="notice">Latest workout: ${escapeHtml(dashboard.latestWorkout.name)} · ${dashboard.latestWorkout.distanceMiles} mi · ${dashboard.latestWorkout.movingMinutes} min</div>`
                  : ""
              }
            </article>
            <article class="card">
              <h2>Connected Providers</h2>
              <div class="stack">
                ${dashboard.providers.map(renderProviderCard).join("")}
              </div>
            </article>
          </div>
          <div class="stack">
            <article class="card">
              <h3>What to Build Next</h3>
              <ul class="recommendations">
                ${dashboard.recommendations.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}
              </ul>
            </article>
            <article class="card">
              <h3>API Readiness</h3>
              <ul>
                <li>Strava can run live once its client credentials are set.</li>
                <li>Garmin can complete OAuth when approved program endpoints are added to the environment.</li>
                <li>The provider layer is isolated so new wearables can be added without rewriting the dashboard.</li>
              </ul>
            </article>
          </div>
        </section>
      </main>
    </body>
  </html>`;
}

function renderProviderCard(provider: RunnerDashboard["providers"][number]): string {
  const badgeClass = provider.connected ? "pill ok" : provider.configured ? "pill warn" : "pill";
  const badgeText = provider.connected ? "Connected" : provider.configured ? "Ready" : "Needs setup";
  const profile = provider.profile ? `<div class="small">Athlete: ${escapeHtml(provider.profile.displayName)}</div>` : "";
  const sampleActivities =
    provider.activities.length > 0
      ? `<ul>${provider.activities
          .slice(0, 3)
          .map((activity) => `<li>${escapeHtml(activity.name)} · ${activity.distanceMiles} mi · ${activity.movingMinutes} min</li>`)
          .join("")}</ul>`
      : `<div class="meta">No workouts loaded yet.</div>`;

  return `
    <section class="provider">
      <div class="provider-header">
        <h3>${escapeHtml(provider.displayName)}</h3>
        <span class="${badgeClass}">${badgeText}</span>
      </div>
      ${profile}
      <div class="meta">${escapeHtml(provider.message)}</div>
      ${sampleActivities}
      <div class="provider-actions">
        <a class="btn ${provider.connected ? "btn-secondary" : "btn-primary"}" href="/auth/${provider.provider}/start">
          ${provider.connected ? `Reconnect ${escapeHtml(provider.displayName)}` : `Connect ${escapeHtml(provider.displayName)}`}
        </a>
      </div>
    </section>
  `;
}

function escapeHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
