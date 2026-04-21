import { NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { setSessionCookie } from "@/server/auth/cookies";
import { createSession } from "@/server/auth/session";
import { createUser, issueEmailVerification } from "@/server/auth/user";
import { registerSchema } from "@/server/auth/validation";
import { db } from "@/server/db";
import { sendVerificationEmail } from "@/server/email";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid registration payload." }, { status: 400 });
  }

  const existing = await db.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (existing) {
    return NextResponse.json({ error: "An account already exists for that email." }, { status: 409 });
  }

  const user = await createUser(parsed.data);
  const verificationToken = await issueEmailVerification(user.id);
  const verificationUrl = await sendVerificationEmail({ email: user.email, token: verificationToken });
  const session = await createSession(user.id);

  await writeAuditLog({
    userId: user.id,
    action: "auth.register",
    entityType: "user",
    entityId: user.id,
  });

  const response = NextResponse.json({
    message: "Account created. Verify your email to complete setup.",
    developmentVerificationUrl: process.env.NODE_ENV === "production" ? undefined : verificationUrl,
  });
  setSessionCookie(response, session.rawToken, session.expiresAt);
  return response;
}
