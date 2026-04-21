"use client";

import { Suspense, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

import { Shell } from "@/components/layout/shell";

function VerifyEmailContent() {
  const params = useSearchParams();
  const token = useMemo(() => params.get("token") ?? "", [params]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onVerify() {
    setError(null);
    setMessage(null);

    const response = await fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = (await response.json()) as { message?: string; error?: string };

    if (!response.ok) {
      setError(data.error ?? "Unable to verify email.");
      return;
    }

    setMessage(data.message ?? "Email verified.");
  }

  return (
    <Shell title="Verify email" description="Confirm your account to keep your data and provider connections secure.">
      <section className="panel">
        {!token ? <p className="error-note">Missing verification token.</p> : null}
        <div className="button-row">
          <button className="button" disabled={!token} onClick={onVerify} type="button">
            Verify email
          </button>
        </div>
        {message ? <p className="inline-note">{message}</p> : null}
        {error ? <p className="error-note">{error}</p> : null}
      </section>
    </Shell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<Shell title="Verify email" description="Loading verification token..." />}>
      <VerifyEmailContent />
    </Suspense>
  );
}
