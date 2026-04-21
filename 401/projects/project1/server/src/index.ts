import express from "express";
import { CrawlService } from "./crawlService.js";
import { GraphStore } from "./graphStore.js";
import { JobStore } from "./jobStore.js";
import type { AiConfig, AiMode } from "./types.js";

const app = express();
const port = Number(process.env.PORT ?? 4000);

const jobs = new JobStore();
const graphs = new GraphStore();
const crawler = new CrawlService(jobs, graphs);

app.use(express.json());

app.use((_req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  res.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");

  if (_req.method === "OPTIONS") {
    res.sendStatus(200);
    return;
  }

  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", service: "ai-crawler-kg-server" });
});

app.post("/api/crawl", (req, res) => {
  const seedUrl = String(req.body?.seedUrl ?? "").trim();
  const maxPages = Number(req.body?.maxPages ?? 5);
  const aiModeInput = String(req.body?.aiMode ?? "local").trim().toLowerCase();
  if (aiModeInput !== "local" && aiModeInput !== "api") {
    res.status(400).json({ error: "aiMode must be either 'local' or 'api'" });
    return;
  }
  const aiMode: AiMode = aiModeInput;
  const apiToken = String(req.body?.apiToken ?? "").trim();
  const apiModel = String(req.body?.apiModel ?? "").trim() || undefined;

  if (!seedUrl) {
    res.status(400).json({ error: "seedUrl is required" });
    return;
  }

  try {
    new URL(seedUrl);
  } catch {
    res.status(400).json({ error: "seedUrl must be a valid URL" });
    return;
  }

  if (aiMode === "api" && !apiToken) {
    res.status(400).json({ error: "apiToken is required when aiMode is 'api'" });
    return;
  }

  const aiConfig: AiConfig = {
    mode: aiMode,
    apiToken: aiMode === "api" ? apiToken : undefined,
    apiModel
  };

  const normalizedMax = Number.isFinite(maxPages) ? Math.max(1, Math.min(20, Math.floor(maxPages))) : 5;
  const job = jobs.create(seedUrl, normalizedMax, aiConfig);

  void crawler.runJob(job.id, aiConfig);

  res.status(202).json({
    jobId: job.id,
    status: job.status,
    aiMode: job.aiMode,
    runtimeMode: job.runtimeMode,
    apiModel: job.apiModel
  });
});

app.get("/api/crawl/:jobId", (req, res) => {
  const job = jobs.get(req.params.jobId);

  if (!job) {
    res.status(404).json({ error: "job not found" });
    return;
  }

  res.json(job);
});

app.get("/api/graph", (req, res) => {
  const jobId = String(req.query.jobId ?? "");

  if (!jobId) {
    res.status(400).json({ error: "jobId query param is required" });
    return;
  }

  const graph = graphs.getGraph(jobId);
  const nodeLabel = new Map(graph.nodes.map((node) => [node.id, node.label]));

  res.json({
    nodes: graph.nodes,
    edges: graph.edges.map((edge) => ({
      ...edge,
      fromLabel: nodeLabel.get(edge.from) ?? edge.from,
      toLabel: nodeLabel.get(edge.to) ?? edge.to
    }))
  });
});

app.listen(port, () => {
  console.log(`server listening on http://localhost:${port}`);
});
