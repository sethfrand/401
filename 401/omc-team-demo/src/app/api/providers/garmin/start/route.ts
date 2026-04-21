import { NextRequest, NextResponse } from "next/server";

import { getUserFromRequest } from "@/server/auth/current-user";
import { getGarminAuthUrl } from "@/server/integrations/service";

export async function GET(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.redirect(getGarminAuthUrl(user.id));
}
