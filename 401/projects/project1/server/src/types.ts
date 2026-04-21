export type JobStatus = "queued" | "running" | "done" | "error";
export type AiMode = "local" | "api";
export type AiRuntimeMode = "local" | "api" | "local_fallback";

export interface AiConfig {
  mode: AiMode;
  apiToken?: string;
  apiModel?: string;
}

export interface GraphNode {
  id: string;
  type: "page" | "entity";
  label: string;
  metadata?: Record<string, unknown>;
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  type: "MENTIONS" | "CO_OCCURS" | "LINKS_TO";
  weight?: number;
}

export interface CrawlJob {
  id: string;
  seedUrl: string;
  maxPages: number;
  aiMode: AiMode;
  apiModel?: string;
  runtimeMode: AiRuntimeMode;
  status: JobStatus;
  createdAt: string;
  pagesCrawled: number;
  warnings: string[];
  error?: string;
}
