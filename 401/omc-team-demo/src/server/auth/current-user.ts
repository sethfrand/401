import type { NextRequest } from "next/server";
import { cookies } from "next/headers";

import { env } from "@/server/env";
import { getSessionByRawToken } from "@/server/auth/session";

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(env.sessionCookieName)?.value;
  if (!token) {
    return null;
  }

  const session = await getSessionByRawToken(token);
  return session?.user ?? null;
}

export async function getUserFromRequest(request: NextRequest) {
  const token = request.cookies.get(env.sessionCookieName)?.value;
  if (!token) {
    return null;
  }

  const session = await getSessionByRawToken(token);
  return session?.user ?? null;
}
