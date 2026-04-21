import { randomBytes } from "node:crypto";

import { db } from "@/server/db";
import { env } from "@/server/env";
import { hashValue } from "@/server/crypto";

export async function createSession(userId: string) {
  const rawToken = randomBytes(32).toString("hex");
  const sessionTokenHash = await hashValue(rawToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlDays * 24 * 60 * 60 * 1000);

  await db.session.create({
    data: {
      userId,
      sessionTokenHash,
      expiresAt,
    },
  });

  return { rawToken, expiresAt };
}

export async function getSessionByRawToken(rawToken: string) {
  const sessionTokenHash = await hashValue(rawToken);
  const session = await db.session.findUnique({
    where: { sessionTokenHash },
    include: { user: true },
  });

  if (!session || session.expiresAt <= new Date()) {
    return null;
  }

  return session;
}

export async function invalidateSession(rawToken: string) {
  const sessionTokenHash = await hashValue(rawToken);
  await db.session.deleteMany({
    where: { sessionTokenHash },
  });
}
