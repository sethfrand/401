import { NextRequest, NextResponse } from "next/server";

import { handleGarminCallback } from "@/server/integrations/service";

export async function GET(request: NextRequest) {
  try {
    await handleGarminCallback(request.nextUrl.searchParams);
    return NextResponse.redirect(new URL("/settings/integrations", request.url));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Garmin connection failed.";
    return NextResponse.redirect(new URL(`/settings/integrations?error=${encodeURIComponent(message)}`, request.url));
  }
}
