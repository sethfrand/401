import { NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { setSessionCookie } from "@/server/auth/cookies";
import { createSession } from "@/server/auth/session";
import { authenticateUser } from "@/server/auth/user";
import { loginSchema } from "@/server/auth/validation";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid login payload." }, { status: 400 });
  }

  const user = await authenticateUser(parsed.data.email, parsed.data.password);
  if (!user) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const session = await createSession(user.id);
  await writeAuditLog({
    userId: user.id,
    action: "auth.login",
    entityType: "session",
  });

  const response = NextResponse.json({
    emailVerified: Boolean(user.emailVerifiedAt),
  });
  setSessionCookie(response, session.rawToken, session.expiresAt);
  return response;
}
