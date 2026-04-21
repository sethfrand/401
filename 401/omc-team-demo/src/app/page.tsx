import Link from "next/link";

import { Shell } from "@/components/layout/shell";

export default function HomePage() {
  return (
    <Shell
      title="Your marathon command center"
      description="PacePilot brings Garmin health, Strava training history, AI coaching, and race-plan generation into one secure web app."
    >
      <section className="panel grid two">
        <article>
          <h2>What you get</h2>
          <ul>
            <li>Local account security with provider linking</li>
            <li>Unified dashboard for mileage, recovery, and readiness</li>
            <li>Coach + explainer chat grounded in your own metrics</li>
            <li>Marathon plan generation with weekly workout structure</li>
          </ul>
        </article>
        <article>
          <h2>Built for real launch paths</h2>
          <ul>
            <li>Garmin and Strava OAuth connection flows</li>
            <li>Encrypted provider token storage</li>
            <li>Audit logs for auth, sync, and AI actions</li>
            <li>Production-minded env and observability seams</li>
          </ul>
        </article>
      </section>
      <div className="hero-actions">
        <Link href="/register" className="button">
          Create account
        </Link>
        <Link href="/dashboard" className="button-secondary">
          View dashboard
        </Link>
      </div>
    </Shell>
  );
}
