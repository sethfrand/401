"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import { Shell } from "@/components/layout/shell";

function ResetPasswordContent() {
  const params = useSearchParams();
  const token = useMemo(() => params.get("token") ?? "", [params]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(formData: FormData) {
    setError(null);
    setMessage(null);

    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token,
        password: String(formData.get("password") || ""),
      }),
    });
    const data = (await response.json()) as { message?: string; error?: string };

    if (!response.ok) {
      setError(data.error ?? "Unable to reset password.");
      return;
    }

    setMessage(data.message ?? "Password reset complete. You can now sign in.");
  }

  return (
    <Shell title="Choose a new password" description="Reset your account password using the token in your email.">
      <section className="panel">
        {!token ? <p className="error-note">Missing reset token.</p> : null}
        <form action={onSubmit}>
          <label>
            New password
            <input name="password" type="password" minLength={10} required />
          </label>
          <button className="button" disabled={!token} type="submit">
            Save new password
          </button>
        </form>
        {message ? <p className="inline-note">{message}</p> : null}
        {error ? <p className="error-note">{error}</p> : null}
      </section>
    </Shell>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<Shell title="Choose a new password" description="Loading reset token..." />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
