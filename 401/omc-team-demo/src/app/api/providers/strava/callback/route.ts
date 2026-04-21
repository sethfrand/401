import { NextRequest, NextResponse } from "next/server";

import { handleStravaCallback } from "@/server/integrations/service";

export async function GET(request: NextRequest) {
  try {
    await handleStravaCallback(request.nextUrl.searchParams);
    return NextResponse.redirect(new URL("/settings/integrations", request.url));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Strava connection failed.";
    return NextResponse.redirect(new URL(`/settings/integrations?error=${encodeURIComponent(message)}`, request.url));
  }
}
