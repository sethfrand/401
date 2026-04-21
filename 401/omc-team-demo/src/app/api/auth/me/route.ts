import { NextRequest, NextResponse } from "next/server";

import { getUserFromRequest } from "@/server/auth/current-user";

export async function GET(request: NextRequest) {
  const user = await getUserFromRequest(request);
  return NextResponse.json({
    user: user
      ? {
          id: user.id,
          email: user.email,
          name: user.name,
          emailVerifiedAt: user.emailVerifiedAt,
        }
      : null,
  });
}
