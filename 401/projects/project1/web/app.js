const form = document.querySelector("#crawl-form");
const statusCard = document.querySelector("#run-status");
const modeMeta = document.querySelector("#mode-meta");
const runWarnings = document.querySelector("#run-warnings");
const entityList = document.querySelector("#entity-list");
const graphPreview = document.querySelector("#graph-preview");
const apiFields = document.querySelector("#api-fields");
const modeInputs = document.querySelectorAll('input[name="aiMode"]');
const apiTokenInput = document.querySelector("#api-token");
const apiModelInput = document.querySelector("#api-model");

const API_BASE = "http://localhost:4000/api";

function setStatus(text, state = "idle", selectedMode = "n/a", runtimeMode = "n/a") {
  statusCard.className = `status-card ${state}`;
  statusCard.textContent = text;
  modeMeta.textContent = `Mode: ${selectedMode} | Runtime: ${runtimeMode}`;
}

function setWarnings(warnings) {
  const items = Array.isArray(warnings) ? warnings.filter((item) => typeof item === "string" && item.trim()) : [];
  runWarnings.innerHTML = "";
  runWarnings.classList.toggle("hidden", items.length === 0);
  if (!items.length) {
    return;
  }

  for (const warning of items) {
    const li = document.createElement("li");
    li.textContent = warning;
    runWarnings.append(li);
  }
}

function currentMode() {
  const selected = [...modeInputs].find((input) => input.checked);
  return selected?.value ?? "local";
}

function updateModeFields() {
  const isApi = currentMode() === "api";
  apiFields.classList.toggle("hidden", !isApi);
  apiFields.setAttribute("aria-hidden", String(!isApi));
  apiTokenInput.required = isApi;
  if (!isApi) {
    apiTokenInput.value = "";
    apiModelInput.value = "";
  }
}

function renderEntities(nodes) {
  const entities = nodes.filter((n) => n.type === "entity").slice(0, 14);
  entityList.innerHTML = "";

  if (!entities.length) {
    entityList.innerHTML = "<li>No entities extracted.</li>";
    return;
  }

  for (const entity of entities) {
    const li = document.createElement("li");
    li.textContent = `${entity.label} (${entity.metadata?.occurrences ?? 1})`;
    entityList.append(li);
  }
}

function renderGraph(edges) {
  graphPreview.innerHTML = "";

  if (!edges.length) {
    graphPreview.textContent = "No graph edges available.";
    return;
  }

  for (const edge of edges.slice(0, 18)) {
    const row = document.createElement("div");
    row.className = "edge-row";
    row.innerHTML = `<span class="edge-from">${edge.fromLabel}</span> <span>--${edge.type.toLowerCase()}--></span> <span class="edge-to">${edge.toLabel}</span>`;
    graphPreview.append(row);
  }
}

async function loadGraph(jobId) {
  const res = await fetch(`${API_BASE}/graph?jobId=${encodeURIComponent(jobId)}`);

  if (!res.ok) {
    throw new Error("Failed to load graph");
  }

  const graph = await res.json();
  renderEntities(graph.nodes ?? []);
  renderGraph(graph.edges ?? []);
}

async function pollJob(jobId, selectedMode) {
  while (true) {
    const res = await fetch(`${API_BASE}/crawl/${encodeURIComponent(jobId)}`);

    if (!res.ok) {
      throw new Error("Failed to read crawl status");
    }

    const job = await res.json();
    const runtimeMode = job.runtimeMode ?? "n/a";
    setWarnings(job.warnings);
    setStatus(
      `Job ${job.status}. Pages crawled: ${job.pagesCrawled}/${job.maxPages}`,
      job.status === "running" ? "running" : job.status === "done" ? "done" : job.status === "error" ? "error" : "idle",
      selectedMode,
      runtimeMode
    );

    if (job.status === "done") {
      await loadGraph(jobId);
      return;
    }

    if (job.status === "error") {
      throw new Error(job.error || "Crawl failed");
    }

    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

form?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData(form);
  const seedUrl = String(formData.get("seedUrl") || "").trim();
  const maxPages = Number(formData.get("maxPages") || 5);
  const aiMode = String(formData.get("aiMode") || "local").trim();
  const apiToken = String(formData.get("apiToken") || "").trim();
  const apiModel = String(formData.get("apiModel") || "").trim();

  if (!seedUrl) {
    setStatus("Provide a seed URL.", "error");
    return;
  }

  if (aiMode === "api" && !apiToken) {
    setStatus("Provide an API token for API mode.", "error", aiMode, "n/a");
    return;
  }

  setStatus("Submitting crawl job...", "running", aiMode, "pending");
  setWarnings([]);
  entityList.innerHTML = "<li>Waiting for crawl results...</li>";
  graphPreview.textContent = "Graph will appear after crawl completes.";

  try {
    const payload = { seedUrl, maxPages, aiMode };
    if (aiMode === "api") {
      payload.apiToken = apiToken;
      if (apiModel) {
        payload.apiModel = apiModel;
      }
    }

    const createRes = await fetch(`${API_BASE}/crawl`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    if (!createRes.ok) {
      const payload = await createRes.json().catch(() => ({}));
      throw new Error(payload.error || "Failed to create crawl job");
    }

    const data = await createRes.json();
    const runtimeMode = data.runtimeMode ?? "pending";
    setStatus("Crawl job accepted.", "running", aiMode, runtimeMode);
    await pollJob(data.jobId, aiMode);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Unknown error";
    setStatus(msg, "error", aiMode, "n/a");
  }
});

for (const input of modeInputs) {
  input.addEventListener("change", updateModeFields);
}

updateModeFields();
