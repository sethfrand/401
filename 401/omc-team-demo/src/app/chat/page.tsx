import { redirect } from "next/navigation";

import { CoachConsole } from "@/components/chat/coach-console";
import { Shell } from "@/components/layout/shell";
import { getCurrentUser } from "@/server/auth/current-user";
import { db } from "@/server/db";

export default async function ChatPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const latestThread = await db.chatThread.findFirst({
    where: { userId: user.id },
    orderBy: { updatedAt: "desc" },
    include: {
      messages: {
        orderBy: { createdAt: "asc" },
        take: 12,
      },
    },
  });

  return (
    <Shell title="AI coach + data explainer" description="Ask what the data means, request coaching guidance, or review training trends.">
      <CoachConsole
        initialMessages={
          latestThread?.messages
            .filter((message) => message.role !== "SYSTEM")
            .map((message) => ({
              id: message.id,
              role: message.role as "USER" | "ASSISTANT",
              content: message.content,
              provenance:
                message.metadata && typeof message.metadata === "object" && "provenance" in message.metadata
                  ? ((message.metadata as { provenance?: string[] }).provenance ?? [])
                  : [],
            })) ?? []
        }
        initialThreadId={latestThread?.id}
      />
    </Shell>
  );
}
