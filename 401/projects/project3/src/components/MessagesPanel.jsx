export default function MessagesPanel({
  me,
  users,
  threads,
  contacts,
  selectedThreadId,
  setSelectedThreadId,
  activeThread,
  draftMessage,
  setDraftMessage,
  onStartThread,
  onSendMessage
}) {
  return (
    <section className="panel messages-grid">
      <aside>
        <h2>Threads</h2>
        <div className="stack">
          {threads
            .filter((t) => t.participants.includes(me.id))
            .map((thread) => {
              const otherId = thread.participants.find((id) => id !== me.id);
              const other = users.find((u) => u.id === otherId);
              return (
                <button
                  key={thread.id}
                  className={thread.id === selectedThreadId ? "active" : ""}
                  onClick={() => setSelectedThreadId(thread.id)}
                >
                  {other?.fullName || "Direct thread"}
                </button>
              );
            })}
        </div>

        <h3>Start chat</h3>
        <div className="stack">
          {contacts.map((contact) => (
            <button key={contact.id} onClick={() => onStartThread(contact.id)}>
              Message {contact.fullName}
            </button>
          ))}
        </div>
      </aside>

      <div>
        <h2>Conversation</h2>
        <div className="message-box">
          {activeThread?.messages.length ? null : <p className="muted">No messages yet.</p>}
          {activeThread?.messages.map((message) => {
            const sender = users.find((u) => u.id === message.senderId);
            return (
              <p key={message.id}>
                <strong>{sender?.username}:</strong> {message.text}
              </p>
            );
          })}
        </div>
        <div className="row">
          <input
            value={draftMessage}
            onChange={(e) => setDraftMessage(e.target.value)}
            placeholder="Type a message"
          />
          <button onClick={onSendMessage}>Send</button>
        </div>
      </div>
    </section>
  );
}
