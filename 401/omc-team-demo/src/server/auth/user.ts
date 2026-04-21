import { randomBytes } from "node:crypto";

import { db } from "@/server/db";
import { hashPassword, hashValue, verifyPassword } from "@/server/crypto";

export async function createUser(input: { email: string; password: string; name?: string }) {
  const passwordHash = await hashPassword(input.password);
  return db.user.create({
    data: {
      email: input.email.toLowerCase(),
      passwordHash,
      name: input.name,
    },
  });
}

export async function authenticateUser(email: string, password: string) {
  const user = await db.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!user) {
    return null;
  }

  const valid = await verifyPassword(password, user.passwordHash);
  return valid ? user : null;
}

export async function issueEmailVerification(userId: string) {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = await hashValue(rawToken);
  await db.emailVerification.create({
    data: {
      userId,
      tokenHash,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24),
    },
  });

  return rawToken;
}

export async function issuePasswordReset(userId: string) {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = await hashValue(rawToken);
  await db.passwordReset.create({
    data: {
      userId,
      tokenHash,
      expiresAt: new Date(Date.now() + 1000 * 60 * 30),
    },
  });

  return rawToken;
}
