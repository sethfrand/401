import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { writeAuditLog } from "@/server/audit";
import { getUserFromRequest } from "@/server/auth/current-user";
import { db } from "@/server/db";

const requestSchema = z.object({
  planId: z.string().min(1),
});

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json();
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan selection." }, { status: 400 });
  }

  const plan = await db.trainingPlan.findFirst({
    where: {
      id: parsed.data.planId,
      userId: user.id,
    },
  });
  if (!plan) {
    return NextResponse.json({ error: "Plan not found." }, { status: 404 });
  }

  await db.$transaction([
    db.trainingPlan.updateMany({
      where: {
        userId: user.id,
        status: "ACCEPTED",
      },
      data: {
        status: "ARCHIVED",
      },
    }),
    db.trainingPlan.update({
      where: { id: plan.id },
      data: {
        status: "ACCEPTED",
        acceptedAt: new Date(),
      },
    }),
  ]);

  await writeAuditLog({
    userId: user.id,
    action: "plan.accepted",
    entityType: "training_plan",
    entityId: plan.id,
  });

  return NextResponse.json({ message: "Plan accepted and marked as your active build." });
}
