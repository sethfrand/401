const sections = [...document.querySelectorAll(".page-section")];
const navLinks = [...document.querySelectorAll("[data-route]")];
const navToggle = document.getElementById("navToggle");
const nav = document.querySelector(".site-nav");

function setActive(route) {
  const target = route || "home";

  sections.forEach((section) => {
    section.classList.toggle("is-active", section.id === target);
  });

  navLinks.forEach((link) => {
    link.classList.toggle("is-active", link.dataset.route === target);
  });

  document.title = `Student Portfolio · ${target[0].toUpperCase()}${target.slice(1)}`;
}

function handleRouteChange() {
  const hash = window.location.hash.replace("#", "");
  const routeExists = sections.some((section) => section.id === hash);
  setActive(routeExists ? hash : "home");
}

function closeMenu() {
  nav.classList.remove("is-open");
  navToggle.setAttribute("aria-expanded", "false");
}

navToggle.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("is-open");
  navToggle.setAttribute("aria-expanded", String(isOpen));
});

navLinks.forEach((link) => {
  link.addEventListener("click", () => {
    closeMenu();
  });
});

window.addEventListener("hashchange", handleRouteChange);
handleRouteChange();
