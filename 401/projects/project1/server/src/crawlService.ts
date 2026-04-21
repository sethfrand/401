import { createExtractionProvider } from "./aiProvider.js";
import { extractEntitiesLocal, extractLinks, stripHtml, type ExtractedEntity } from "./extract.js";
import { GraphStore } from "./graphStore.js";
import { JobStore } from "./jobStore.js";
import type { AiConfig } from "./types.js";

export class CrawlService {
  constructor(
    private readonly jobs: JobStore,
    private readonly graphs: GraphStore
  ) {}

  async runJob(jobId: string, aiConfig: AiConfig): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      return;
    }

    this.jobs.setStatus(jobId, "running");
    this.graphs.initJob(jobId);

    const queue: string[] = [job.seedUrl];
    const visited = new Set<string>();

    try {
      while (queue.length && visited.size < job.maxPages) {
        const currentUrl = queue.shift();
        if (!currentUrl || visited.has(currentUrl)) {
          continue;
        }

        visited.add(currentUrl);
        const response = await fetch(currentUrl, {
          headers: {
            "User-Agent": "CrawlerGraphLab/0.1"
          }
        });

        if (!response.ok) {
          continue;
        }

        const html = await response.text();
        const text = stripHtml(html);
        const provider = createExtractionProvider({
          mode: job.aiMode,
          apiModel: job.apiModel,
          apiToken: aiConfig.apiToken
        });
        let entities: ExtractedEntity[];

        try {
          entities = await provider.extractEntities(text);
          this.jobs.update(jobId, { runtimeMode: job.aiMode });
        } catch (error) {
          if (job.aiMode === "api") {
            const message = error instanceof Error ? error.message : "API extractor unavailable";
            const currentJob = this.jobs.get(jobId);
            const warnings = [...(currentJob?.warnings ?? []), `Fell back to local extraction: ${message}`];
            entities = extractEntitiesLocal(text);
            this.jobs.update(jobId, { runtimeMode: "local_fallback", warnings });
          } else {
            throw error;
          }
        }
        const links = extractLinks(html, currentUrl);

        const pageNodeId = `page:${currentUrl}`;
        this.graphs.addNode(jobId, {
          id: pageNodeId,
          type: "page",
          label: currentUrl,
          metadata: { textLength: text.length }
        });

        for (const entity of entities) {
          const entityNodeId = `entity:${entity.label.toLowerCase().replace(/\s+/g, "_")}`;
          this.graphs.addNode(jobId, {
            id: entityNodeId,
            type: "entity",
            label: entity.label,
            metadata: { occurrences: entity.count }
          });

          this.graphs.addEdge(jobId, {
            id: `${pageNodeId}->${entityNodeId}:mentions`,
            from: pageNodeId,
            to: entityNodeId,
            type: "MENTIONS",
            weight: entity.count
          });
        }

        for (let i = 0; i < Math.min(entities.length, 10); i += 1) {
          const left = entities[i];
          const right = entities[i + 1];
          if (!left || !right) {
            break;
          }

          const leftId = `entity:${left.label.toLowerCase().replace(/\s+/g, "_")}`;
          const rightId = `entity:${right.label.toLowerCase().replace(/\s+/g, "_")}`;

          this.graphs.addEdge(jobId, {
            id: `${leftId}->${rightId}:co`,
            from: leftId,
            to: rightId,
            type: "CO_OCCURS",
            weight: Math.min(left.count, right.count)
          });
        }

        for (const link of links) {
          if (!visited.has(link) && queue.length < job.maxPages * 3) {
            queue.push(link);
          }

          const targetNodeId = `page:${link}`;
          this.graphs.addNode(jobId, {
            id: targetNodeId,
            type: "page",
            label: link
          });

          this.graphs.addEdge(jobId, {
            id: `${pageNodeId}->${targetNodeId}:link`,
            from: pageNodeId,
            to: targetNodeId,
            type: "LINKS_TO"
          });
        }

        this.jobs.update(jobId, { pagesCrawled: visited.size });
      }

      this.jobs.setStatus(jobId, "done");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown crawl error";
      this.jobs.setStatus(jobId, "error", message);
    }
  }
}
