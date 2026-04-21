import Link from "next/link";

import { getCurrentUser } from "@/server/auth/current-user";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/chat", label: "Coach" },
  { href: "/plans", label: "Plans" },
  { href: "/settings/integrations", label: "Integrations" },
] as const;

export async function AppNav() {
  const user = await getCurrentUser();

  return (
    <header className="shell-header">
      <div>
        <Link href="/" className="brand-mark">
          PacePilot
        </Link>
        <p className="muted">Train smarter with one view across Garmin, Strava, health, and coaching.</p>
      </div>

      <nav className="nav-links" aria-label="Primary">
        {links.map((link) => (
          <Link key={link.href} href={link.href}>
            {link.label}
          </Link>
        ))}
        {user ? <span className="user-badge">{user.email}</span> : <Link href="/login">Login</Link>}
      </nav>
    </header>
  );
}
