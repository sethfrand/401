import { NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { passwordResetSchema } from "@/server/auth/validation";
import { db } from "@/server/db";
import { hashPassword, hashValue } from "@/server/crypto";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = passwordResetSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reset request." }, { status: 400 });
  }

  const tokenHash = await hashValue(parsed.data.token);
  const record = await db.passwordReset.findUnique({
    where: { tokenHash },
  });

  if (!record || record.consumedAt || record.expiresAt <= new Date()) {
    return NextResponse.json({ error: "Reset token is invalid or expired." }, { status: 400 });
  }

  const passwordHash = await hashPassword(parsed.data.password);
  await db.$transaction([
    db.passwordReset.update({
      where: { id: record.id },
      data: { consumedAt: new Date() },
    }),
    db.user.update({
      where: { id: record.userId },
      data: { passwordHash },
    }),
    db.session.deleteMany({ where: { userId: record.userId } }),
  ]);

  await writeAuditLog({
    userId: record.userId,
    action: "auth.password_reset_completed",
    entityType: "user",
    entityId: record.userId,
  });

  return NextResponse.json({ message: "Password reset complete. Sign in with your new password." });
}
