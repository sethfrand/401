"use client";

import { useState } from "react";
import Link from "next/link";

import { Shell } from "@/components/layout/shell";

export default function RegisterPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(formData: FormData) {
    setLoading(true);
    setError(null);
    setMessage(null);

    const payload = {
      name: String(formData.get("name") || ""),
      email: String(formData.get("email") || ""),
      password: String(formData.get("password") || ""),
    };

    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as { message?: string; error?: string; developmentVerificationUrl?: string };

    if (!response.ok) {
      setError(data.error ?? "Unable to create account.");
      setLoading(false);
      return;
    }

    const notes = [data.message ?? "Account created."];
    if (data.developmentVerificationUrl) {
      notes.push(`Local verification link: ${data.developmentVerificationUrl}`);
    }
    setMessage(notes.join(" "));
    setLoading(false);
  }

  return (
    <Shell title="Create your PacePilot account" description="Set up a local account, then connect Garmin and Strava from settings.">
      <section className="panel">
        <form
          action={async (formData) => {
            await onSubmit(formData);
          }}
        >
          <label>
            Name
            <input name="name" placeholder="Alex Runner" />
          </label>
          <label>
            Email
            <input name="email" type="email" placeholder="you@example.com" required />
          </label>
          <label>
            Password
            <input name="password" type="password" placeholder="At least 10 characters" required minLength={10} />
          </label>
          <div className="button-row">
            <button className="button" disabled={loading} type="submit">
              {loading ? "Creating account..." : "Create account"}
            </button>
            <Link className="button-secondary" href="/login">
              Already have an account?
            </Link>
          </div>
        </form>
        {message ? <p className="inline-note">{message}</p> : null}
        {error ? <p className="error-note">{error}</p> : null}
      </section>
    </Shell>
  );
}
