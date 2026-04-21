import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { writeAuditLog } from "@/server/audit";
import { getUserFromRequest } from "@/server/auth/current-user";
import { generateChatReply, saveChatExchange } from "@/server/chat/service";

const requestSchema = z.object({
  message: z.string().min(1).max(2000),
  threadId: z.string().optional(),
});

export async function POST(request: NextRequest) {
  const user = await getUserFromRequest(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json();
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid chat request." }, { status: 400 });
  }

  const result = await generateChatReply(user.id, parsed.data.message);
  const thread = await saveChatExchange({
    userId: user.id,
    threadId: parsed.data.threadId,
    userMessage: parsed.data.message,
    assistantMessage: result.reply,
    provenance: result.provenance,
  });

  await writeAuditLog({
    userId: user.id,
    action: "chat.reply_generated",
    entityType: "chat_thread",
    entityId: thread.id,
  });

  return NextResponse.json({
    threadId: thread.id,
    reply: result.reply,
    provenance: result.provenance,
  });
}
