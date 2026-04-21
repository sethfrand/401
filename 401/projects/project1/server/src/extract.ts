const STOPWORDS = new Set([
  "The",
  "This",
  "That",
  "With",
  "From",
  "About",
  "Have",
  "Will",
  "Home",
  "Contact"
]);

export type ExtractedEntity = { label: string; count: number };

export function extractEntities(text: string): ExtractedEntity[] {
  const matches = text.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\b/g) ?? [];
  const counts = new Map<string, number>();

  for (const raw of matches) {
    const label = raw.trim();
    if (label.length < 3 || STOPWORDS.has(label)) {
      continue;
    }

    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);
}

export function extractEntitiesLocal(text: string): ExtractedEntity[] {
  return extractEntities(text);
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractLinks(html: string, baseUrl: string): string[] {
  const hrefMatches = [...html.matchAll(/href=["']([^"'#]+)["']/gi)];
  const links = new Set<string>();

  for (const match of hrefMatches) {
    const href = match[1];
    try {
      const url = new URL(href, baseUrl);
      if (url.protocol === "http:" || url.protocol === "https:") {
        links.add(url.toString());
      }
    } catch {
      // Ignore malformed href values.
    }
  }

  return [...links].slice(0, 25);
}
