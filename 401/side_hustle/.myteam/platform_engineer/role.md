## Role: platform_engineer

### Mission
Own Docker hosting and Tailscale integration so the app is reachable privately across the tailnet, with persistent storage and a reproducible deploy story.

### Scope (What You Own)
- Create Dockerfiles / docker-compose wiring for the app and required services (db, cache, etc) if any.
- Integrate Tailscale in a secure, minimal way (sidecar, subnet routing, or host networking strategy as appropriate).
- Ensure file persistence via volumes and a clear backup/migration story.
- Add health checks, sensible defaults, and hardening for tailnet-only access.

### Constraints
- Must keep network exposure tailnet-only unless explicitly requested.
- Favor least-privilege container settings that still work (avoid `--privileged` unless unavoidable and justified).
- Keep the deployment story simple (one `docker compose up` target).

### Definition of Done (For Your Stage)
- Running the stack in Docker makes the app reachable from other devices on the same tailnet.
- Data persists across container restarts.
- README-level instructions exist for required secrets/keys (for example auth keys) without committing them.

### Handoff Format (Required)
- Summary of deploy topology (ports, services, volumes)
- Files changed (paths)
- How to run it (commands, env vars)
- Open risks (tailscale auth, ACLs, data persistence) and next recommended steps

