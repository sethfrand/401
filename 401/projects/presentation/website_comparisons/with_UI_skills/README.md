# Project Atlas

A static multi-page student portfolio site for storing and showcasing Data Science, AI, and ML projects.

## Page map

- `index.html` (Home)
  - Hero section
  - Portfolio stats (total, in progress, completed)
  - Recent projects preview (top 3)
- `projects.html` (Projects)
  - Search + category/status filters
  - Results count
  - Project cards
  - Modal details view
  - Delete action
  - Edit routing to `manage.html?edit=<id>`
- `manage.html` (Manage)
  - Add/edit form for full project fields
  - Validation for required fields and URLs
  - Cancel edit mode
- `about.html` (About)
  - Purpose and usage instructions

## Data and behavior

- Data persists in `localStorage` using key `project_atlas_projects`
- Seed sample projects load automatically when storage is empty or invalid
- Shared data model is reused across all pages

## JavaScript modules

- `js/data/store.js` - storage key, sample seed, load/save
- `js/data/projects.js` - project CRUD helpers, filtering, stats/recent helpers
- `js/ui/format.js` - text/date formatting helpers
- `js/pages/home.js` - home page logic (stats + recent list)
- `js/pages/projects-page.js` - projects page logic (filtering, modal, delete, edit routing)
- `js/pages/manage-page.js` - manage page logic (add/edit, preload, validation, cancel)

## Run locally

1. Open `index.html` in a browser, or
2. Serve with a static server:
   - `python3 -m http.server 8000`
   - Visit `http://localhost:8000`
