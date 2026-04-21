import type { Metadata } from "next";
import "@/app/globals.css";

import { AppNav } from "@/components/layout/app-nav";

export const metadata: Metadata = {
  title: "PacePilot",
  description: "A production-oriented marathon runner dashboard with Garmin, Strava, and AI coaching.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <AppNav />
          {children}
        </div>
      </body>
    </html>
  );
}
