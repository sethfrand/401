import { deleteProject, getFilteredProjects, getProjectById } from "../data/projects.js";
import { normalizeText, toPrettyDate } from "../ui/format.js";

const projectList = document.getElementById("projectList");
const template = document.getElementById("projectCardTemplate");

const searchInput = document.getElementById("searchInput");
const filterCategory = document.getElementById("filterCategory");
const filterStatus = document.getElementById("filterStatus");
const clearFiltersBtn = document.getElementById("clearFiltersBtn");
const resultsCountEl = document.getElementById("resultsCount");

const projectDetailModal = document.getElementById("projectDetailModal");
const modalTitle = document.getElementById("modalTitle");
const modalDescription = document.getElementById("modalDescription");
const modalCategory = document.getElementById("modalCategory");
const modalTech = document.getElementById("modalTech");
const modalStatus = document.getElementById("modalStatus");
const modalDate = document.getElementById("modalDate");
const modalRepo = document.getElementById("modalRepo");
const modalDemo = document.getElementById("modalDemo");
const closeModalBtn = document.getElementById("closeModalBtn");

let lastFocusedElement = null;

function getFilterState() {
  return {
    search: searchInput.value,
    category: filterCategory.value,
    status: filterStatus.value,
  };
}

function hasActiveFilters() {
  return (
    normalizeText(searchInput.value).length > 0 ||
    filterCategory.value !== "All" ||
    filterStatus.value !== "All"
  );
}

function clearFilters() {
  searchInput.value = "";
  filterCategory.value = "All";
  filterStatus.value = "All";
  renderProjects();
}

function buildEmptyState() {
  const empty = document.createElement("section");
  empty.className = "empty-state";

  const message = document.createElement("p");
  message.textContent = hasActiveFilters()
    ? "No projects match your current search or filters."
    : "No projects yet. Add your first project to start building your portfolio.";

  const actions = document.createElement("div");
  actions.className = "empty-actions";

  if (hasActiveFilters()) {
    const clearButton = document.createElement("button");
    clearButton.type = "button";
    clearButton.className = "secondary";
    clearButton.textContent = "Clear Filters";
    clearButton.addEventListener("click", clearFilters);
    actions.appendChild(clearButton);
  }

  const addLink = document.createElement("a");
  addLink.className = "button-link";
  addLink.href = "manage.html";
  addLink.textContent = "Add New Project";
  actions.appendChild(addLink);

  empty.append(message, actions);
  return empty;
}

function setModalLinks(project) {
  modalRepo.href = project.repoUrl;

  if (project.demoUrl) {
    modalDemo.href = project.demoUrl;
    modalDemo.removeAttribute("aria-disabled");
    modalDemo.style.pointerEvents = "";
    modalDemo.style.opacity = "";
    return;
  }

  modalDemo.removeAttribute("href");
  modalDemo.setAttribute("aria-disabled", "true");
  modalDemo.style.pointerEvents = "none";
  modalDemo.style.opacity = "0.55";
}

function openProjectDetails(project, triggerElement) {
  lastFocusedElement = triggerElement || document.activeElement;

  modalTitle.textContent = project.title;
  modalDescription.textContent = project.description;
  modalCategory.textContent = project.category;
  modalTech.textContent = project.techStack;
  modalStatus.textContent = project.status;
  modalDate.textContent = toPrettyDate(project.date);
  setModalLinks(project);

  if (typeof projectDetailModal.showModal === "function") {
    projectDetailModal.showModal();
  } else {
    projectDetailModal.setAttribute("open", "true");
  }

  closeModalBtn.focus();
}

function closeProjectDetails() {
  if (projectDetailModal.open && typeof projectDetailModal.close === "function") {
    projectDetailModal.close();
  } else {
    projectDetailModal.removeAttribute("open");
  }

  if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
    lastFocusedElement.focus();
  }
}

function renderProjects() {
  const filtered = getFilteredProjects(getFilterState());

  projectList.innerHTML = "";
  resultsCountEl.textContent = String(filtered.length);

  if (!filtered.length) {
    projectList.appendChild(buildEmptyState());
    return;
  }

  filtered.forEach((project) => {
    const fragment = template.content.cloneNode(true);
    const card = fragment.querySelector(".project-card");

    card.id = `project-${project.id}`;

    fragment.querySelector(".card-title").textContent = project.title;
    fragment.querySelector(".category-badge").textContent = project.category;
    fragment.querySelector(".card-description").textContent = project.description;
    fragment.querySelector(".card-stack").textContent = `Stack: ${project.techStack}`;
    fragment.querySelector(".status-badge").textContent = project.status;

    const timeEl = fragment.querySelector(".card-date");
    timeEl.dateTime = project.date;
    timeEl.textContent = toPrettyDate(project.date);

    const repoLink = fragment.querySelector(".repo-link");
    repoLink.href = project.repoUrl;

    const demoLink = fragment.querySelector(".demo-link");
    if (project.demoUrl) {
      demoLink.href = project.demoUrl;
      demoLink.textContent = "Demo";
      demoLink.removeAttribute("aria-disabled");
      demoLink.style.pointerEvents = "";
      demoLink.style.opacity = "";
    } else {
      demoLink.removeAttribute("href");
      demoLink.textContent = "No Demo";
      demoLink.style.pointerEvents = "none";
      demoLink.style.opacity = "0.55";
      demoLink.setAttribute("aria-disabled", "true");
    }

    const viewButton = fragment.querySelector(".view-btn");
    const editLink = fragment.querySelector(".edit-link");
    const deleteButton = fragment.querySelector(".delete-btn");

    viewButton.setAttribute("aria-label", `View details for ${project.title}`);
    editLink.setAttribute("aria-label", `Edit project ${project.title}`);
    editLink.href = `manage.html?edit=${encodeURIComponent(project.id)}`;
    deleteButton.setAttribute("aria-label", `Delete project ${project.title}`);

    viewButton.addEventListener("click", (event) => {
      openProjectDetails(project, event.currentTarget);
    });

    deleteButton.addEventListener("click", () => {
      const confirmed = window.confirm(`Delete \"${project.title}\"?`);
      if (!confirmed) return;

      const deleted = deleteProject(project.id);
      if (!deleted) return;

      if (projectDetailModal.open) closeProjectDetails();
      renderProjects();
    });

    projectList.appendChild(fragment);
  });
}

function focusCardFromHash() {
  if (!window.location.hash.startsWith("#project-")) return;

  const card = document.querySelector(window.location.hash);
  if (card) {
    card.setAttribute("tabindex", "-1");
    card.focus();
  }
}

function bindModalEvents() {
  closeModalBtn.addEventListener("click", closeProjectDetails);

  projectDetailModal.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeProjectDetails();
  });

  projectDetailModal.addEventListener("click", (event) => {
    if (event.target === projectDetailModal) {
      closeProjectDetails();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && projectDetailModal.open) {
      event.preventDefault();
      closeProjectDetails();
    }
  });
}

function bindEvents() {
  [searchInput, filterCategory, filterStatus].forEach((control) => {
    control.addEventListener("input", renderProjects);
    control.addEventListener("change", renderProjects);
  });

  clearFiltersBtn.addEventListener("click", clearFilters);
  bindModalEvents();
}

function init() {
  bindEvents();
  renderProjects();
  focusCardFromHash();

  const projectId = window.location.hash.replace("#project-", "");
  const linkedProject = getProjectById(projectId);
  if (linkedProject) {
    const targetButton = document.querySelector(`#project-${CSS.escape(projectId)} .view-btn`);
    if (targetButton) {
      openProjectDetails(linkedProject, targetButton);
    }
  }
}

init();
