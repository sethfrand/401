import { NextRequest, NextResponse } from "next/server";

import { processPendingSyncJobs } from "@/server/jobs/service";

function isAuthorized(request: NextRequest) {
  const secret = process.env.INTERNAL_CRON_SECRET ?? "";
  if (!secret) {
    return false;
  }

  return request.headers.get("x-internal-cron-secret") === secret;
}

async function handleRequest(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const limitParam = request.nextUrl.searchParams.get("limit");
  const limit = limitParam ? Number.parseInt(limitParam, 10) : 10;
  const summary = await processPendingSyncJobs(Number.isNaN(limit) ? 10 : limit);

  return NextResponse.json({
    ok: true,
    summary,
    processedAt: new Date().toISOString(),
  });
}

export async function GET(request: NextRequest) {
  return handleRequest(request);
}

export async function POST(request: NextRequest) {
  return handleRequest(request);
}
