import { NextResponse } from "next/server";

import { writeAuditLog } from "@/server/audit";
import { passwordResetRequestSchema } from "@/server/auth/validation";
import { db } from "@/server/db";
import { sendPasswordResetEmail } from "@/server/email";
import { issuePasswordReset } from "@/server/auth/user";

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = passwordResetRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid email address." }, { status: 400 });
  }

  const user = await db.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
  if (!user) {
    return NextResponse.json({ message: "If the account exists, a reset link has been prepared." });
  }

  const resetToken = await issuePasswordReset(user.id);
  const resetUrl = await sendPasswordResetEmail({ email: user.email, token: resetToken });

  await writeAuditLog({
    userId: user.id,
    action: "auth.password_reset_requested",
    entityType: "user",
    entityId: user.id,
  });

  return NextResponse.json({
    message: "If the account exists, a reset link has been prepared.",
    developmentResetUrl: process.env.NODE_ENV === "production" ? undefined : resetUrl,
  });
}
