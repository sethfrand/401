export function appStyles(): string {
  return `
    :root {
      color-scheme: light;
      --bg: #f3ede2;
      --surface: rgba(255,255,255,0.82);
      --surface-strong: #fff9f0;
      --ink: #1c221f;
      --muted: #56615a;
      --line: rgba(28,34,31,0.12);
      --accent: #e4552d;
      --accent-deep: #992f16;
      --accent-soft: rgba(228,85,45,0.12);
      --ok: #0a7a52;
      --warn: #9f5b00;
      --radius: 24px;
      --shadow: 0 24px 80px rgba(31, 27, 18, 0.12);
    }

    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: "Iowan Old Style", "Palatino Linotype", serif;
      color: var(--ink);
      background:
        radial-gradient(circle at top left, rgba(228,85,45,0.18), transparent 28%),
        radial-gradient(circle at top right, rgba(10,122,82,0.12), transparent 24%),
        linear-gradient(180deg, #f7f2e8 0%, var(--bg) 100%);
    }

    a { color: inherit; text-decoration: none; }

    .shell {
      width: min(1180px, calc(100vw - 32px));
      margin: 32px auto 56px;
    }

    .hero {
      padding: 32px;
      border: 1px solid var(--line);
      border-radius: 36px;
      background:
        linear-gradient(135deg, rgba(255,249,240,0.96), rgba(255,255,255,0.72)),
        var(--surface);
      box-shadow: var(--shadow);
      overflow: hidden;
      position: relative;
    }

    .hero::after {
      content: "";
      position: absolute;
      width: 320px;
      height: 320px;
      right: -90px;
      top: -120px;
      background: radial-gradient(circle, rgba(228,85,45,0.22), transparent 65%);
      pointer-events: none;
    }

    .eyebrow {
      font-family: "Avenir Next", "Helvetica Neue", sans-serif;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      font-size: 0.76rem;
      color: var(--accent-deep);
      margin-bottom: 12px;
    }

    h1 {
      font-size: clamp(2.4rem, 5vw, 4.8rem);
      line-height: 0.94;
      margin: 0;
      max-width: 11ch;
    }

    .hero-copy {
      max-width: 62ch;
      font-size: 1.06rem;
      line-height: 1.6;
      color: var(--muted);
      margin: 20px 0 0;
    }

    .actions, .grid, .provider-actions, .recommendations {
      display: grid;
      gap: 16px;
    }

    .actions {
      margin-top: 28px;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    }

    .btn {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      min-height: 54px;
      padding: 0 18px;
      border-radius: 999px;
      border: 1px solid transparent;
      font-family: "Avenir Next", "Helvetica Neue", sans-serif;
      font-weight: 700;
      transition: transform 160ms ease, box-shadow 160ms ease, border-color 160ms ease;
    }

    .btn:hover { transform: translateY(-1px); }
    .btn-primary {
      background: var(--accent);
      color: white;
      box-shadow: 0 18px 28px rgba(228,85,45,0.24);
    }
    .btn-secondary {
      background: rgba(255,255,255,0.68);
      border-color: var(--line);
    }

    .grid {
      margin-top: 22px;
      grid-template-columns: 1.2fr 0.8fr;
      align-items: start;
    }

    .stack {
      display: grid;
      gap: 18px;
    }

    .card {
      padding: 24px;
      border-radius: var(--radius);
      border: 1px solid var(--line);
      background: var(--surface);
      backdrop-filter: blur(16px);
      box-shadow: 0 18px 50px rgba(31, 27, 18, 0.08);
    }

    .card h2, .card h3 {
      margin: 0 0 12px;
      font-size: 1.35rem;
    }

    .stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      margin-top: 18px;
    }

    .stat {
      padding: 18px;
      border-radius: 18px;
      background: var(--surface-strong);
      border: 1px solid var(--line);
    }

    .stat strong {
      display: block;
      font-size: 1.9rem;
      line-height: 1;
      margin-bottom: 6px;
    }

    .meta, .pill, .small {
      font-family: "Avenir Next", "Helvetica Neue", sans-serif;
    }

    .meta {
      color: var(--muted);
      font-size: 0.94rem;
    }

    .provider {
      display: grid;
      gap: 14px;
      padding: 20px;
      border-radius: 22px;
      background: rgba(255,255,255,0.72);
      border: 1px solid var(--line);
    }

    .provider-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }

    .pill {
      display: inline-flex;
      align-items: center;
      padding: 7px 12px;
      border-radius: 999px;
      font-size: 0.8rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      background: var(--accent-soft);
      color: var(--accent-deep);
    }

    .pill.ok {
      background: rgba(10,122,82,0.12);
      color: var(--ok);
    }

    .pill.warn {
      background: rgba(159,91,0,0.14);
      color: var(--warn);
    }

    ul {
      margin: 0;
      padding-left: 18px;
      color: var(--muted);
    }

    li + li { margin-top: 8px; }

    .notice {
      margin-top: 18px;
      padding: 14px 16px;
      border-radius: 16px;
      border: 1px solid rgba(159,91,0,0.24);
      background: rgba(255,247,230,0.92);
      color: #6b4d19;
      font-family: "Avenir Next", "Helvetica Neue", sans-serif;
    }

    @media (max-width: 920px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `;
}
