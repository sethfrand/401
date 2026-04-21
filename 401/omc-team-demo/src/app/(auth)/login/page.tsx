"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { Shell } from "@/components/layout/shell";

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(formData: FormData) {
    setLoading(true);
    setError(null);

    const payload = {
      email: String(formData.get("email") || ""),
      password: String(formData.get("password") || ""),
    };

    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = (await response.json()) as { error?: string };

    if (!response.ok) {
      setError(data.error ?? "Unable to sign in.");
      setLoading(false);
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <Shell title="Welcome back" description="Sign in with your PacePilot account to see your training command center.">
      <section className="panel">
        <form action={onSubmit}>
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <label>
            Password
            <input name="password" type="password" required />
          </label>
          <div className="button-row">
            <button className="button" disabled={loading} type="submit">
              {loading ? "Signing in..." : "Sign in"}
            </button>
            <Link className="button-secondary" href="/forgot-password">
              Forgot password
            </Link>
          </div>
        </form>
        {error ? <p className="error-note">{error}</p> : null}
      </section>
    </Shell>
  );
}
