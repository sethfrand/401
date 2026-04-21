import type { ReactNode } from "react";

export function Shell({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <main className="page-shell">
      <section className="page-hero">
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </section>
      {children}
    </main>
  );
}
