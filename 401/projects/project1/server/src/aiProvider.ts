import { extractEntitiesLocal, type ExtractedEntity } from "./extract.js";
import type { AiConfig } from "./types.js";

export interface ExtractionProvider {
  extractEntities(text: string): Promise<ExtractedEntity[]>;
}

class LocalExtractionProvider implements ExtractionProvider {
  async extractEntities(text: string): Promise<ExtractedEntity[]> {
    return extractEntitiesLocal(text);
  }
}

class ApiExtractionProvider implements ExtractionProvider {
  constructor(
    private readonly token: string,
    private readonly model: string | undefined
  ) {}

  async extractEntities(text: string): Promise<ExtractedEntity[]> {
    const baseUrl = process.env.AI_EXTRACT_API_URL;
    if (!baseUrl) {
      throw new Error("AI_EXTRACT_API_URL is not configured");
    }

    const response = await fetch(baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.token}`
      },
      body: JSON.stringify({
        model: this.model ?? "default",
        text
      })
    });

    if (!response.ok) {
      throw new Error(`API extractor failed with status ${response.status}`);
    }

    const payload = (await response.json()) as {
      entities?: Array<{ label?: unknown; count?: unknown }>;
    };

    const entities = payload.entities ?? [];
    return entities
      .map((item) => ({
        label: typeof item.label === "string" ? item.label.trim() : "",
        count: typeof item.count === "number" && Number.isFinite(item.count) ? Math.max(1, Math.floor(item.count)) : 1
      }))
      .filter((item) => item.label.length > 0)
      .slice(0, 20);
  }
}

export function createExtractionProvider(ai: AiConfig): ExtractionProvider {
  if (ai.mode === "api") {
    if (!ai.apiToken) {
      throw new Error("apiToken is required for api mode");
    }
    return new ApiExtractionProvider(ai.apiToken, ai.apiModel);
  }

  return new LocalExtractionProvider();
}
