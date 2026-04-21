import { NextRequest, NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { clearSessionCookie } from "@/server/auth/cookies";
import { getUserFromRequest } from "@/server/auth/current-user";
import { invalidateSession } from "@/server/auth/session";
import { env } from "@/server/env";

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  const token = request.cookies.get(env.sessionCookieName)?.value;

  if (token) {
    await invalidateSession(token);
  }

  await writeAuditLog({
    userId: user?.id,
    action: "auth.logout",
    entityType: "session",
  });

  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
