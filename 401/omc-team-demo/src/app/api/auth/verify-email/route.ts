import { NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { verifyEmailSchema } from "@/server/auth/validation";
import { db } from "@/server/db";
import { hashValue } from "@/server/crypto";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = verifyEmailSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid verification token." }, { status: 400 });
  }

  const tokenHash = await hashValue(parsed.data.token);
  const record = await db.emailVerification.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!record || record.consumedAt || record.expiresAt <= new Date()) {
    return NextResponse.json({ error: "Verification token is invalid or expired." }, { status: 400 });
  }

  await db.$transaction([
    db.emailVerification.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    db.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: new Date() },
    }),
  ]);

  await writeAuditLog({
    userId: record.userId,
    action: "auth.verify_email",
    entityType: "user",
    entityId: record.userId,
  });

  return NextResponse.json({ message: "Email verified. You can continue to your dashboard." });
}
