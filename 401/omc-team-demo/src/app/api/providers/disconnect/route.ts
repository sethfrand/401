import { Provider } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";

import { getUserFromRequest } from "@/server/auth/current-user";
import { disconnectProvider } from "@/server/integrations/service";

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const formData = await request.formData();
  const providerInput = String(formData.get("provider") ?? "").toUpperCase();
  if (providerInput !== "STRAVA" && providerInput !== "GARMIN") {
    return NextResponse.redirect(new URL("/settings/integrations?error=Unknown%20provider", request.url));
  }

  await disconnectProvider(user.id, providerInput as Provider);
  return NextResponse.redirect(new URL("/settings/integrations", request.url));
}
