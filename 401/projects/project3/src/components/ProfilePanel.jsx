export default function ProfilePanel({ me, bioDraft, setBioDraft, onSaveProfile }) {
  return (
    <section className="panel">
      <h2>Profile</h2>
      <p>
        <strong>{me.fullName}</strong> @{me.username}
      </p>
      <label htmlFor="bio">Bio</label>
      <textarea
        id="bio"
        value={bioDraft}
        onChange={(e) => setBioDraft(e.target.value)}
        rows={4}
      />
      <div className="row">
        <button onClick={onSaveProfile}>Save profile</button>
      </div>
    </section>
  );
}
