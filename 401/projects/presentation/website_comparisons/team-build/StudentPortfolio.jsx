import React, { useMemo, useState } from "react";

const css = `
:root {
  --font-sans: "Sora", sans-serif;
  --font-serif: "Spectral", serif;
  --bg: #f6f6f2;
  --bg-elevated: #ffffff;
  --ink: #1f2528;
  --muted: #5f6b73;
  --accent: #0b7a75;
  --accent-strong: #075f5b;
  --accent-soft: #e3f2ef;
  --border: #e1e5e2;
  --shadow: 0 10px 30px rgba(18, 28, 32, 0.08);
  --radius-lg: 20px;
  --radius-md: 14px;
  --radius-sm: 10px;
  --space-1: 6px;
  --space-2: 10px;
  --space-3: 16px;
  --space-4: 24px;
  --space-5: 32px;
  --space-6: 44px;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  font-family: var(--font-sans);
  color: var(--ink);
  background:
    radial-gradient(1200px 800px at 10% -10%, #e8f2ef 0%, transparent 60%),
    radial-gradient(900px 700px at 110% 10%, #f3efe7 0%, transparent 55%),
    var(--bg);
  min-height: 100vh;
}

.page-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 10;
  backdrop-filter: blur(14px);
  background: rgba(246, 246, 242, 0.88);
  border-bottom: 1px solid var(--border);
}

.topbar-inner {
  max-width: 1100px;
  margin: 0 auto;
  padding: var(--space-3) var(--space-4);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
}

.brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.brand .name {
  font-weight: 600;
  font-size: 1.05rem;
}

.brand .role {
  font-size: 0.85rem;
  color: var(--muted);
}

.nav {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.nav button {
  border: 1px solid transparent;
  background: transparent;
  color: var(--muted);
  font-size: 0.9rem;
  padding: 8px 14px;
  border-radius: 999px;
  cursor: pointer;
  transition: all 180ms ease;
}

.nav button[aria-current="page"] {
  background: var(--accent-soft);
  color: var(--accent-strong);
  border-color: rgba(11, 122, 117, 0.2);
  font-weight: 600;
}

.nav button:hover {
  color: var(--ink);
}

.content {
  flex: 1;
  max-width: 1100px;
  margin: 0 auto;
  padding: var(--space-5) var(--space-4) var(--space-6);
  width: 100%;
}

.page {
  display: none;
  animation: fadeIn 300ms ease;
}

.page.active {
  display: block;
}

@keyframes fadeIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr);
  gap: var(--space-5);
  align-items: center;
}

.hero h1 {
  font-family: var(--font-serif);
  font-size: clamp(2.4rem, 4vw, 3.4rem);
  margin: 0 0 var(--space-3);
  letter-spacing: -0.02em;
}

.hero p {
  font-size: 1.05rem;
  color: var(--muted);
  margin: 0 0 var(--space-4);
}

.hero-actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.button-primary,
.button-secondary {
  border-radius: 999px;
  padding: 10px 18px;
  font-size: 0.95rem;
  border: 1px solid transparent;
  cursor: pointer;
  transition: all 180ms ease;
}

.button-primary {
  background: var(--accent);
  color: white;
  box-shadow: 0 8px 20px rgba(11, 122, 117, 0.2);
}

.button-primary:hover {
  background: var(--accent-strong);
}

.button-secondary {
  background: transparent;
  border-color: var(--border);
  color: var(--ink);
}

.button-secondary:hover {
  border-color: rgba(31, 37, 40, 0.25);
}

.panel {
  background: var(--bg-elevated);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
  border: 1px solid var(--border);
  box-shadow: var(--shadow);
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-4);
}

.stat {
  background: #f9faf8;
  border-radius: var(--radius-md);
  padding: var(--space-3);
  border: 1px solid rgba(31, 37, 40, 0.06);
}

.stat .value {
  font-size: 1.4rem;
  font-weight: 600;
}

.section-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin: var(--space-5) 0 var(--space-3);
}

.section-title h2 {
  margin: 0;
  font-size: 1.4rem;
}

.section-title span {
  color: var(--muted);
  font-size: 0.9rem;
}

.card-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: var(--space-3);
}

.project-card {
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg-elevated);
  padding: var(--space-3);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.project-card h3 {
  margin: 0;
  font-size: 1.1rem;
}

.tag-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.tag {
  font-size: 0.75rem;
  padding: 4px 10px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-strong);
}

.meta {
  color: var(--muted);
  font-size: 0.9rem;
}

.layout-two {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
  gap: var(--space-4);
}

.timeline {
  display: grid;
  gap: var(--space-3);
}

.timeline-item {
  padding: var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border);
  background: var(--bg-elevated);
}

.contact-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-4);
}

.input-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.9rem;
}

.input-field input,
.input-field textarea {
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  font-family: var(--font-sans);
  font-size: 0.95rem;
}

.input-field textarea {
  min-height: 120px;
  resize: vertical;
}

.form-row {
  display: grid;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}

.form-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.status-pill {
  font-size: 0.85rem;
  color: var(--muted);
}

.footer {
  border-top: 1px solid var(--border);
  padding: var(--space-4);
  text-align: center;
  color: var(--muted);
  font-size: 0.85rem;
}

@media (max-width: 900px) {
  .hero,
  .layout-two,
  .contact-grid {
    grid-template-columns: 1fr;
  }

  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .topbar-inner {
    flex-direction: column;
    align-items: flex-start;
  }

  .nav {
    width: 100%;
  }

  .stat-grid {
    grid-template-columns: 1fr;
  }
}
`;

const profile = {
  name: "Avery Chen",
  role: "Data Science & AI Student",
  location: "Seattle, WA",
  summary:
    "I build data products that help cities, clinics, and climate teams make decisions faster. My focus is applied ML, reproducible pipelines, and explainable results.",
  availability: "Open to 2026 internships",
};

const projects = [
  {
    title: "City Transit Demand Forecasting",
    summary:
      "LSTM + Prophet ensemble to forecast daily ridership across 42 stations with seasonality-aware calibration.",
    impact: "MAPE improved by 18% vs baseline",
    stack: ["Time Series", "Python", "MLflow"],
  },
  {
    title: "Wildfire Risk Segmentation",
    summary:
      "Clustered satellite-derived vegetation indices to prioritize high-risk zones for mitigation planning.",
    impact: "Identified 3 actionable risk tiers",
    stack: ["Remote Sensing", "GeoPandas", "XGBoost"],
  },
  {
    title: "Clinical Notes Summarizer",
    summary:
      "Fine-tuned a compact transformer to generate discharge summaries with human-in-the-loop QA.",
    impact: "Reduced review time by 26%",
    stack: ["NLP", "PyTorch", "Prompt QA"],
  },
  {
    title: "Energy Load Anomaly Monitor",
    summary:
      "Streaming anomaly detection for smart-grid data with real-time alerting and drift checks.",
    impact: "Flagged 97% of known incidents",
    stack: ["Streaming", "Kafka", "Isolation Forest"],
  },
];

const experience = [
  {
    role: "Data Science Research Assistant",
    org: "UW Information School",
    time: "Sep 2024 - Present",
    detail:
      "Built reproducible pipelines for public safety datasets, emphasizing bias checks and model cards.",
  },
  {
    role: "AI Product Intern",
    org: "Nimble Health",
    time: "Jun 2024 - Aug 2024",
    detail:
      "Prototyped a clinical summarization workflow and coordinated evaluation with 6 clinicians.",
  },
];

const education = {
  program: "B.S. Data Science, Minor in Ethics",
  school: "University of Washington",
  time: "Expected May 2026",
  focus: "ML systems, causal inference, and human-centered AI",
};

const skills = [
  "Python",
  "SQL",
  "PyTorch",
  "MLflow",
  "Airflow",
  "Snowflake",
  "Docker",
  "Tableau",
  "FastAPI",
];

export default function StudentPortfolio() {
  const [activePage, setActivePage] = useState("Home");
  const [formState, setFormState] = useState("idle");
  const [formData, setFormData] = useState({ name: "", email: "", message: "" });

  const pageStats = useMemo(
    () => [
      { label: "Projects shipped", value: "12" },
      { label: "Research posters", value: "3" },
      { label: "Open-source prs", value: "18" },
    ],
    []
  );

  const handleSubmit = (event) => {
    event.preventDefault();
    if (formState === "sending") return;
    setFormState("sending");
    setTimeout(() => {
      setFormState("sent");
    }, 900);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  return (
    <div className="page-shell">
      <style>{css}</style>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="name">{profile.name}</span>
            <span className="role">{profile.role}</span>
          </div>
          <nav className="nav" aria-label="Primary">
            {["Home", "Projects", "About", "Contact"].map((page) => (
              <button
                key={page}
                type="button"
                onClick={() => setActivePage(page)}
                aria-current={activePage === page ? "page" : undefined}
              >
                {page}
              </button>
            ))}
          </nav>
        </div>
      </header>

      <main className="content">
        <section className={`page ${activePage === "Home" ? "active" : ""}`}>
          <div className="hero">
            <div>
              <p className="meta">{profile.location} · {profile.availability}</p>
              <h1>Designing applied AI that stays explainable and usable.</h1>
              <p>{profile.summary}</p>
              <div className="hero-actions">
                <button className="button-primary" type="button" onClick={() => setActivePage("Projects")}>View Projects</button>
                <button className="button-secondary" type="button">Download Resume</button>
              </div>
              <div className="stat-grid">
                {pageStats.map((stat) => (
                  <div className="stat" key={stat.label}>
                    <div className="value">{stat.value}</div>
                    <div className="meta">{stat.label}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="panel">
              <h3>Now building</h3>
              <p className="meta">
                A community-scale air quality dashboard combining EPA sensors, satellite data, and model uncertainty overlays.
              </p>
              <div className="tag-row">
                <span className="tag">Bayesian</span>
                <span className="tag">Dashboard</span>
                <span className="tag">Data Viz</span>
              </div>
              <div className="section-title" style={{ marginTop: "24px" }}>
                <h2>Highlights</h2>
                <span>2025-2026</span>
              </div>
              <ul className="meta" style={{ paddingLeft: "18px", margin: 0 }}>
                <li>Built a reproducible feature store for municipal data.</li>
                <li>Presented poster at Cascadia AI Symposium.</li>
                <li>Co-authored a fairness evaluation checklist.</li>
              </ul>
            </div>
          </div>

          <div className="section-title">
            <h2>Featured projects</h2>
            <span>Applied ML, end-to-end</span>
          </div>
          <div className="card-grid">
            {projects.slice(0, 3).map((project) => (
              <div className="project-card" key={project.title}>
                <h3>{project.title}</h3>
                <p className="meta">{project.summary}</p>
                <div className="tag-row">
                  {project.stack.map((tag) => (
                    <span className="tag" key={tag}>{tag}</span>
                  ))}
                </div>
                <p className="meta"><strong>{project.impact}</strong></p>
              </div>
            ))}
          </div>
        </section>

        <section className={`page ${activePage === "Projects" ? "active" : ""}`}>
          <div className="section-title">
            <h2>Projects</h2>
            <span>Filters by domain and deployment</span>
          </div>
          <div className="tag-row" style={{ marginBottom: "16px" }}>
            <span className="tag">All</span>
            <span className="tag">NLP</span>
            <span className="tag">Time Series</span>
            <span className="tag">Geospatial</span>
            <span className="tag">Streaming</span>
          </div>
          <div className="card-grid">
            {projects.map((project) => (
              <div className="project-card" key={project.title}>
                <h3>{project.title}</h3>
                <p className="meta">{project.summary}</p>
                <p className="meta"><strong>{project.impact}</strong></p>
                <div className="tag-row">
                  {project.stack.map((tag) => (
                    <span className="tag" key={tag}>{tag}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={`page ${activePage === "About" ? "active" : ""}`}>
          <div className="layout-two">
            <div>
              <div className="section-title">
                <h2>About</h2>
                <span>Philosophy + focus</span>
              </div>
              <div className="panel">
                <p className="meta">
                  I care about reproducibility, clear evaluation, and making sure models map to the people who rely on them.
                  My work prioritizes decision support, transparency, and tooling that accelerates experimentation without
                  obscuring risk.
                </p>
                <div className="section-title" style={{ marginTop: "20px" }}>
                  <h2>Toolbelt</h2>
                  <span>Daily stack</span>
                </div>
                <div className="tag-row">
                  {skills.map((skill) => (
                    <span className="tag" key={skill}>{skill}</span>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <div className="section-title">
                <h2>Education</h2>
                <span>{education.time}</span>
              </div>
              <div className="timeline">
                <div className="timeline-item">
                  <strong>{education.program}</strong>
                  <p className="meta">{education.school}</p>
                  <p className="meta">{education.focus}</p>
                </div>
              </div>
              <div className="section-title">
                <h2>Experience</h2>
                <span>Recent roles</span>
              </div>
              <div className="timeline">
                {experience.map((item) => (
                  <div className="timeline-item" key={item.role}>
                    <strong>{item.role}</strong>
                    <p className="meta">{item.org} · {item.time}</p>
                    <p className="meta">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className={`page ${activePage === "Contact" ? "active" : ""}`}>
          <div className="section-title">
            <h2>Contact</h2>
            <span>Let’s collaborate on applied AI</span>
          </div>
          <div className="contact-grid">
            <div className="panel">
              <h3>Ways to connect</h3>
              <p className="meta">Email is best for research or internships. I respond within 48 hours.</p>
              <div className="stat-grid" style={{ marginTop: "16px" }}>
                <div className="stat">
                  <div className="value">avery.chen@uw.edu</div>
                  <div className="meta">Primary email</div>
                </div>
                <div className="stat">
                  <div className="value">github.com/averychen</div>
                  <div className="meta">Projects + notebooks</div>
                </div>
                <div className="stat">
                  <div className="value">linkedin.com/in/averychen</div>
                  <div className="meta">Research updates</div>
                </div>
              </div>
            </div>

            <form className="panel" onSubmit={handleSubmit} aria-live="polite">
              <h3>Send a message</h3>
              <div className="form-row">
                <label className="input-field">
                  Name
                  <input name="name" value={formData.name} onChange={handleChange} placeholder="Your name" />
                </label>
                <label className="input-field">
                  Email
                  <input name="email" value={formData.email} onChange={handleChange} placeholder="you@email.com" />
                </label>
                <label className="input-field">
                  Message
                  <textarea name="message" value={formData.message} onChange={handleChange} placeholder="Project idea or role details" />
                </label>
              </div>
              <div className="form-actions">
                <button className="button-primary" type="submit">
                  {formState === "sending" ? "Sending..." : formState === "sent" ? "Message sent" : "Send message"}
                </button>
                <span className="status-pill">
                  {formState === "sent" ? "Thanks! I will follow up soon." : ""}
                </span>
              </div>
            </form>
          </div>
        </section>
      </main>

      <footer className="footer">
        © 2026 Avery Chen · Data Science & AI Portfolio
      </footer>
    </div>
  );
}
