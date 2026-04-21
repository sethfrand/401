import { NextRequest, NextResponse } from "next/server";

import { getUserFromRequest } from "@/server/auth/current-user";
import { syncGarminAccount } from "@/server/integrations/service";

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  try {
    await syncGarminAccount(user.id);
    return NextResponse.redirect(new URL("/dashboard", request.url));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Garmin sync failed.";
    return NextResponse.redirect(new URL(`/settings/integrations?error=${encodeURIComponent(message)}`, request.url));
  }
}
