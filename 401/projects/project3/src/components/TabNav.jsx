const tabs = ["Feed", "Messages", "Notifications", "Profile"];

export default function TabNav({ activeTab, onChange, unreadCount }) {
  return (
    <nav className="tabs">
      {tabs.map((tab) => (
        <button
          key={tab}
          className={tab === activeTab ? "active" : ""}
          onClick={() => onChange(tab)}
        >
          {tab}
          {tab === "Notifications" && unreadCount > 0 ? (
            <span className="pill">{unreadCount}</span>
          ) : null}
        </button>
      ))}
    </nav>
  );
}
