export default function AppHeader({ me, onSignOut }) {
  return (
    <header className="top-bar panel panel-soft">
      <div>
        <p className="eyebrow">Prototype</p>
        <h1>Pulse Social</h1>
        <p className="subtitle">React social media demo with in-app state</p>
      </div>
      {me ? (
        <button className="ghost" onClick={onSignOut}>
          Sign out
        </button>
      ) : null}
    </header>
  );
}
