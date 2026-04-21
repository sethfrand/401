export default function NotificationsPanel({ notifications, onMarkAllRead, fmt }) {
  return (
    <section className="panel">
      <div className="row spread">
        <h2>Notifications</h2>
        <button onClick={onMarkAllRead}>Mark all read</button>
      </div>
      <div className="stack">
        {notifications.length === 0 ? <p>No notifications yet.</p> : null}
        {notifications.map((n) => (
          <article key={n.id} className={n.read ? "notification read" : "notification"}>
            <p>{n.message}</p>
            <time>{fmt(n.createdAt)}</time>
          </article>
        ))}
      </div>
    </section>
  );
}
