export const STORAGE_KEY = "project_atlas_projects";

const sampleProjects = [
  {
    id: "sample-campus-energy-forecast",
    title: "Campus Energy Forecast",
    category: "Data Science",
    techStack: "Python, Pandas, Prophet, Plotly",
    description: "Predicted hourly campus energy demand and visualized trend anomalies.",
    repoUrl: "https://github.com/example/campus-energy-forecast",
    demoUrl: "https://example.com/energy-dashboard",
    status: "Completed",
    date: "2025-11-12",
  },
  {
    id: "sample-resume-insight-copilot",
    title: "Resume Insight Copilot",
    category: "AI",
    techStack: "OpenAI API, Node.js, Vercel",
    description: "Built an assistant that gives targeted feedback for data role applications.",
    repoUrl: "https://github.com/example/resume-insight-copilot",
    demoUrl: "https://example.com/resume-copilot",
    status: "In Progress",
    date: "2026-01-20",
  },
  {
    id: "sample-defect-vision-classifier",
    title: "Defect Vision Classifier",
    category: "ML",
    techStack: "PyTorch, FastAPI, Docker",
    description: "Classified manufacturing defects from image batches and logged confidence drift.",
    repoUrl: "https://github.com/example/defect-vision-classifier",
    demoUrl: "",
    status: "Archived",
    date: "2025-08-03",
  },
];

function getSeedProjects() {
  return sampleProjects.map((project) => ({ ...project }));
}

export function loadProjects() {
  const raw = localStorage.getItem(STORAGE_KEY);

  if (!raw) {
    const seeded = getSeedProjects();
    saveProjects(seeded);
    return seeded;
  }

  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("Projects must be an array");
    return parsed;
  } catch {
    const seeded = getSeedProjects();
    saveProjects(seeded);
    return seeded;
  }
}

export function saveProjects(projects) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
}
