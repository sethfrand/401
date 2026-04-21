import { getProjectStats, getRecentProjects } from "../data/projects.js";
import { toPrettyDate } from "../ui/format.js";

const totalProjectsEl = document.getElementById("totalProjects");
const activeProjectsEl = document.getElementById("activeProjects");
const completedProjectsEl = document.getElementById("completedProjects");
const recentProjectsEl = document.getElementById("recentProjects");
const recentTemplate = document.getElementById("recentProjectTemplate");

function updateStats() {
  const stats = getProjectStats();
  totalProjectsEl.textContent = String(stats.total);
  activeProjectsEl.textContent = String(stats.inProgress);
  completedProjectsEl.textContent = String(stats.completed);
}

function renderRecentProjects() {
  const recentProjects = getRecentProjects(3);
  recentProjectsEl.innerHTML = "";

  if (!recentProjects.length) {
    recentProjectsEl.innerHTML = `
      <section class="empty-state">
        <p>No projects yet. Add your first project from the Manage page.</p>
        <div class="empty-actions">
          <a class="button-link" href="manage.html">Add First Project</a>
        </div>
      </section>
    `;
    return;
  }

  recentProjects.forEach((project) => {
    const fragment = recentTemplate.content.cloneNode(true);
    fragment.querySelector(".card-title").textContent = project.title;
    fragment.querySelector(".category-badge").textContent = project.category;
    fragment.querySelector(".card-description").textContent = project.description;
    fragment.querySelector(".card-stack").textContent = `Stack: ${project.techStack}`;
    fragment.querySelector(".status-badge").textContent = project.status;

    const dateEl = fragment.querySelector(".card-date");
    dateEl.dateTime = project.date;
    dateEl.textContent = toPrettyDate(project.date);

    const viewLink = fragment.querySelector(".view-project-link");
    viewLink.href = `projects.html#project-${project.id}`;
    viewLink.setAttribute("aria-label", `View ${project.title} in projects list`);

    recentProjectsEl.appendChild(fragment);
  });
}

function init() {
  updateStats();
  renderRecentProjects();
}

init();
