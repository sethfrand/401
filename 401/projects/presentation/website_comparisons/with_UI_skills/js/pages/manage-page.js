import { createProject, getProjectById, updateProject } from "../data/projects.js";

const form = document.getElementById("projectForm");
const formError = document.getElementById("formError");
const formSuccess = document.getElementById("formSuccess");
const heading = document.getElementById("formHeading");
const saveBtn = document.getElementById("saveBtn");
const cancelEditBtn = document.getElementById("cancelEditBtn");

const query = new URLSearchParams(window.location.search);
let currentEditId = query.get("edit");

function readFormData() {
  return {
    title: document.getElementById("title").value.trim(),
    category: document.getElementById("category").value,
    techStack: document.getElementById("techStack").value.trim(),
    description: document.getElementById("description").value.trim(),
    repoUrl: document.getElementById("repoUrl").value.trim(),
    demoUrl: document.getElementById("demoUrl").value.trim(),
    status: document.getElementById("status").value,
    date: document.getElementById("date").value,
  };
}

function validateFormData(data) {
  const required = ["title", "category", "techStack", "description", "repoUrl", "status", "date"];
  const missing = required.find((field) => !data[field]);
  if (missing) return "Please complete all required fields.";

  try {
    new URL(data.repoUrl);
    if (data.demoUrl) new URL(data.demoUrl);
  } catch {
    return "Please provide valid URLs for repo/demo fields.";
  }

  return "";
}

function setFormMode(project) {
  if (!project) return;

  heading.textContent = "Edit Project";
  saveBtn.textContent = "Update Project";
  cancelEditBtn.hidden = false;

  document.getElementById("title").value = project.title;
  document.getElementById("category").value = project.category;
  document.getElementById("techStack").value = project.techStack;
  document.getElementById("description").value = project.description;
  document.getElementById("repoUrl").value = project.repoUrl;
  document.getElementById("demoUrl").value = project.demoUrl;
  document.getElementById("status").value = project.status;
  document.getElementById("date").value = project.date;
}

function goToCreateMode() {
  form.reset();
  formError.textContent = "";
  formSuccess.textContent = "";
  currentEditId = null;
  heading.textContent = "Add New Project";
  saveBtn.textContent = "Save Project";
  cancelEditBtn.hidden = true;
  window.history.replaceState({}, "", "manage.html");
}

function onSubmit(event) {
  event.preventDefault();
  formError.textContent = "";
  formSuccess.textContent = "";

  const data = readFormData();
  const error = validateFormData(data);

  if (error) {
    formError.textContent = error;
    return;
  }

  if (currentEditId) {
    const updated = updateProject(currentEditId, data);
    if (!updated) {
      formError.textContent = "Project not found. It may have been removed.";
      return;
    }

    window.location.href = `projects.html#project-${updated.id}`;
    return;
  }

  createProject(data);
  form.reset();
  formSuccess.textContent = "Project saved.";
}

function init() {
  const project = currentEditId ? getProjectById(currentEditId) : null;

  if (currentEditId && !project) {
    formError.textContent = "Project not found. You can create a new one below.";
    currentEditId = null;
    window.history.replaceState({}, "", "manage.html");
  }

  if (project) {
    setFormMode(project);
  }

  form.addEventListener("submit", onSubmit);
  cancelEditBtn.addEventListener("click", goToCreateMode);
}

init();
