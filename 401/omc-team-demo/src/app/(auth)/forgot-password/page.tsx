"use client";

import { useState } from "react";

import { Shell } from "@/components/layout/shell";

export default function ForgotPasswordPage() {
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    setError(null);
    setMessage(null);

    const response = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: String(formData.get("email") || "") }),
    });
    const data = (await response.json()) as { message?: string; developmentResetUrl?: string; error?: string };

    if (!response.ok) {
      setError(data.error ?? "Unable to request reset.");
      return;
    }

    const notes = [data.message ?? "If the email exists, a reset link has been prepared."];
    if (data.developmentResetUrl) {
      notes.push(`Local reset link: ${data.developmentResetUrl}`);
    }
    setMessage(notes.join(" "));
  }

  return (
    <Shell title="Reset password" description="Request a reset link for your PacePilot account.">
      <section className="panel">
        <form action={onSubmit}>
          <label>
            Email
            <input name="email" type="email" required />
          </label>
          <button className="button" type="submit">
            Send reset link
          </button>
        </form>
        {message ? <p className="inline-note">{message}</p> : null}
        {error ? <p className="error-note">{error}</p> : null}
      </section>
    </Shell>
  );
}
