import { appUrl, env } from "@/server/env";

async function sendResendEmail(to: string, subject: string, html: string) {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.email.resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.email.from,
      to,
      subject,
      html,
    }),
  });

  if (!response.ok) {
    throw new Error(`Resend email failed: ${response.status}`);
  }
}

export async function sendVerificationEmail(input: { email: string; token: string }) {
  const verificationUrl = appUrl(`/verify-email?token=${encodeURIComponent(input.token)}`);
  const html = `<p>Verify your PacePilot account by opening this link:</p><p><a href="${verificationUrl}">${verificationUrl}</a></p>`;

  if (env.email.resendApiKey) {
    await sendResendEmail(input.email, "Verify your PacePilot account", html);
  }

  return verificationUrl;
}

export async function sendPasswordResetEmail(input: { email: string; token: string }) {
  const resetUrl = appUrl(`/reset-password?token=${encodeURIComponent(input.token)}`);
  const html = `<p>Reset your PacePilot password with this link:</p><p><a href="${resetUrl}">${resetUrl}</a></p>`;

  if (env.email.resendApiKey) {
    await sendResendEmail(input.email, "Reset your PacePilot password", html);
  }

  return resetUrl;
}
