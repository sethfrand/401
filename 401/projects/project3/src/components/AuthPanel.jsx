export default function AuthPanel({ users, newUsername, setNewUsername, onLogin, onRegister }) {
  return (
    <section className="panel auth-panel">
      <h2>Sign in to demo</h2>
      <p className="section-copy">Pick any seeded profile or create a new demo account.</p>
      <div className="grid-2">
        {users.map((u) => (
          <button key={u.id} onClick={() => onLogin(u.id)} className="user-chip">
            <span className="avatar">{u.avatar}</span>
            <span>
              <strong>{u.fullName}</strong>
              <small>@{u.username}</small>
            </span>
          </button>
        ))}
      </div>
      <h3>Create demo account</h3>
      <div className="row">
        <input
          value={newUsername}
          onChange={(e) => setNewUsername(e.target.value)}
          placeholder="new username"
        />
        <button onClick={onRegister}>Register</button>
      </div>
    </section>
  );
}
