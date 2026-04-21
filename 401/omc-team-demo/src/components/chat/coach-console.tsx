"use client";

import { useState } from "react";

type ChatMessage = {
  id: string;
  role: "USER" | "ASSISTANT";
  content: string;
  provenance?: string[];
};

export function CoachConsole({
  initialThreadId,
  initialMessages,
}: {
  initialThreadId?: string;
  initialMessages: ChatMessage[];
}) {
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [threadId, setThreadId] = useState<string | undefined>(initialThreadId);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (!input.trim()) {
      return;
    }

    setLoading(true);
    setError(null);
    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: "USER",
      content: input,
    };
    setMessages((current) => [...current, userMessage]);

    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: input,
        threadId,
      }),
    });
    const data = (await response.json()) as {
      error?: string;
      threadId?: string;
      reply?: string;
      provenance?: string[];
    };

    if (!response.ok) {
      setError(data.error ?? "Unable to reach the coach right now.");
      setLoading(false);
      return;
    }

    setThreadId(data.threadId);
    setMessages((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        role: "ASSISTANT",
        content: data.reply ?? "",
        provenance: data.provenance,
      },
    ]);
    setInput("");
    setLoading(false);
  }

  return (
    <section className="panel">
      <div className="chat-thread">
        {messages.length === 0 ? (
          <p className="muted">
            Ask about your recovery, training load, weekly structure, or marathon build.
          </p>
        ) : null}
        {messages.map((message) => (
          <article className={`chat-bubble ${message.role === "USER" ? "user" : "assistant"}`} key={message.id}>
            <strong>{message.role === "USER" ? "You" : "Coach"}</strong>
            <p>{message.content}</p>
            {message.provenance?.length ? (
              <p className="muted">Grounding: {message.provenance.join(", ")}</p>
            ) : null}
          </article>
        ))}
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <label>
          Message
          <textarea
            name="message"
            onChange={(event) => setInput(event.target.value)}
            placeholder="Why did my long run feel harder this week?"
            value={input}
          />
        </label>
        <div className="button-row">
          <button className="button" disabled={loading} onClick={submit} type="button">
            {loading ? "Thinking..." : "Ask coach"}
          </button>
        </div>
        {error ? <p className="error-note">{error}</p> : null}
      </div>
    </section>
  );
}
