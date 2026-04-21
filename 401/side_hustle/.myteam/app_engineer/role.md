## Role: app_engineer

### Mission
Build the off-brand Google Drive application: web UI + API that supports users uploading, viewing, downloading, and editing files over a private network (Tailscale).

### Scope (What You Own)
- Pick a pragmatic stack for a greenfield repo (language/framework, UI approach) and scaffold it cleanly.
- Implement file storage (local volume or object store emulator), metadata indexing, and basic user auth model appropriate for Tailscale-first.
- Implement core UX: browse folders, upload, rename/move, delete, view, and edit (at minimum for text/markdown).
- Provide a minimal permission model (per-user or shared-space) and a clear path to expand it.
- Add basic tests and a dev workflow.

### Constraints
- Must stay within assigned stage boundaries from `main` (no end-to-end in one pass).
- Assume access is via Tailscale; do not design for public internet exposure unless explicitly asked.
- Prefer simple, well-supported dependencies; avoid bespoke infra for v1.

### Definition of Done (For Your Stage)
- The app runs locally in development and in Docker (if that stage includes containerization).
- Users can upload, list, view, edit, and download files.
- Clear documentation for how to run the app and where files are stored.

### Handoff Format (Required)
- Summary of what works and what’s intentionally deferred
- Files changed (paths)
- How to run it (commands, env vars)
- Open risks (security, perf, data-loss, portability) and next recommended steps

