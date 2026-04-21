import { loadProjects, saveProjects } from "./store.js";
import { normalizeText } from "../ui/format.js";

export function getAllProjects() {
  return loadProjects();
}

export function getProjectById(id) {
  return getAllProjects().find((project) => project.id === id) || null;
}

export function createProject(projectData) {
  const projects = getAllProjects();
  const project = {
    id: crypto.randomUUID(),
    ...projectData,
  };

  projects.push(project);
  saveProjects(projects);
  return project;
}

export function updateProject(id, updates) {
  const projects = getAllProjects();
  const index = projects.findIndex((project) => project.id === id);
  if (index === -1) return null;

  const updated = {
    ...projects[index],
    ...updates,
    id,
  };

  projects[index] = updated;
  saveProjects(projects);
  return updated;
}

export function deleteProject(id) {
  const projects = getAllProjects();
  const next = projects.filter((project) => project.id !== id);

  if (next.length === projects.length) return false;
  saveProjects(next);
  return true;
}

export function getProjectStats() {
  const projects = getAllProjects();

  return {
    total: projects.length,
    inProgress: projects.filter((project) => project.status === "In Progress").length,
    completed: projects.filter((project) => project.status === "Completed").length,
  };
}

export function getRecentProjects(limit = 3) {
  return getAllProjects()
    .slice()
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, limit);
}

export function getFilteredProjects({ search = "", category = "All", status = "All" } = {}) {
  const query = normalizeText(search);

  return getAllProjects()
    .filter((project) => {
      const matchesQuery =
        !query ||
        [project.title, project.techStack, project.description]
          .map(normalizeText)
          .some((text) => text.includes(query));

      const matchesCategory = category === "All" || project.category === category;
      const matchesStatus = status === "All" || project.status === status;

      return matchesQuery && matchesCategory && matchesStatus;
    })
    .sort((a, b) => new Date(b.date) - new Date(a.date));
}
