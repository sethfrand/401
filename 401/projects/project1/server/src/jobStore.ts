import { randomUUID } from "node:crypto";
import type { AiConfig, CrawlJob, JobStatus } from "./types.js";

export class JobStore {
  private jobs = new Map<string, CrawlJob>();

  create(seedUrl: string, maxPages: number, ai: AiConfig): CrawlJob {
    const id = randomUUID();
    const job: CrawlJob = {
      id,
      seedUrl,
      maxPages,
      aiMode: ai.mode,
      apiModel: ai.apiModel,
      runtimeMode: ai.mode,
      status: "queued",
      createdAt: new Date().toISOString(),
      pagesCrawled: 0,
      warnings: []
    };

    this.jobs.set(id, job);
    return { ...job };
  }

  update(jobId: string, patch: Partial<CrawlJob>): CrawlJob {
    const current = this.jobs.get(jobId);
    if (!current) {
      throw new Error(`Unknown job ${jobId}`);
    }

    const next = { ...current, ...patch };
    this.jobs.set(jobId, next);
    return { ...next };
  }

  setStatus(jobId: string, status: JobStatus, error?: string): CrawlJob {
    return this.update(jobId, { status, error });
  }

  get(jobId: string): CrawlJob | null {
    const found = this.jobs.get(jobId);
    return found ? { ...found } : null;
  }
}
