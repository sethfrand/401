# Offbrand Drive (Stage 2: App Only)

This repo contains a private, Tailscale-first file sharing web app (upload, browse, view, download, rename/move, delete, edit).

Stage 2 was intentionally **application-only**. Stage 3 adds Docker + docker-compose + a Tailscale sidecar for tailnet-only access.

## Run Locally

1. Choose a data directory (where uploaded files live). Default is `./data`.

2. Start the server:

```bash
python3 -m offbrand_drive
```

Then open `http://127.0.0.1:8080`.

## Multi-User Setup

By default the app runs in multi-user mode (`OFFBRAND_DRIVE_AUTH_MODE=users`).

1. On first start, open `/setup` to create the initial admin.
2. After login, visit `/admin` to create additional users.
3. If you have existing files in the storage root from an older single-tenant run, `/setup` includes an optional import that moves them into the new admin account.

Security note: if you’re running this over your tailnet (Docker/Tailscale mode), set `OFFBRAND_DRIVE_SETUP_TOKEN` before first start so another tailnet user can’t claim the first admin.

## Local Sandbox Preview (Docker, No Tailscale Auth Key)

If you want to preview the UI and workflows using Docker before configuring Tailscale, use the sandbox compose file. This mode is local-only: it publishes the port on `127.0.0.1` and does not require `TS_AUTHKEY`.

```bash
docker compose -f compose.sandbox.yml up --build
```

Then open `http://127.0.0.1:8080/`.

Notes:
- Data persists in the `offbrand_data_local` Docker volume.
- Sandbox runs in multi-user mode so you can test the real flow locally:
  - Open `/setup` and use the sandbox setup token (default: `local-sandbox`) to create the first admin.
  - After login, open `/admin` to create another user, then log out and log in as that user.
- Sandbox enables extra guardrails (`OFFBRAND_DRIVE_SANDBOX=true`) that reject requests with non-local `Host` headers.
- If you change the published port binding away from `127.0.0.1`, treat it as no longer safe-by-default and set strong secrets.

## Tests

```bash
python3 -m unittest discover -s tests -q
```

## Configuration (Env Vars)

- `OFFBRAND_DRIVE_DATA_DIR` (default: `./data`): storage root.
- `OFFBRAND_DRIVE_HOST` (default: `127.0.0.1`)
- `OFFBRAND_DRIVE_PORT` (default: `8080`)
- `OFFBRAND_DRIVE_AUTH_MODE` (default: `users`): `users`, `disabled`, or `token`.
- `OFFBRAND_DRIVE_SETUP_TOKEN` (default: unset): protects first-run `/setup` (recommended for tailnet deployments).
- `OFFBRAND_DRIVE_TOKEN` (default: unset): only used when `OFFBRAND_DRIVE_AUTH_MODE=token` (token mode requires a token).
- `OFFBRAND_DRIVE_COOKIE_SECURE` (default: unset/false): set true when running behind HTTPS so cookies get the `Secure` attribute.
- `OFFBRAND_DRIVE_SANDBOX` (default: unset/false): enable local preview guardrails.
- `OFFBRAND_DRIVE_SANDBOX_ALLOWED_HOSTS` (default: `localhost,127.0.0.1,[::1]`): comma-separated allowlist for the HTTP `Host` header when sandbox is enabled.

## Notes / Non-Goals (For Stage 2)

- This is a minimal local-first multi-user system (not SSO, not OIDC).
- Sharing is explicit and intentionally simple (v1).

## Sharing (Multi-User)

Storage is isolated per user by default. To collaborate, explicitly share a file or folder:

1. Sign in as the owner and go to `Browse`.
2. Click the item’s `···` menu and choose `Share`.
3. Enter the target username and permission (`ro` or `rw`).
4. The recipient opens `Shared` in the top nav.

Notes:
- `ro` allows list/view/download.
- `rw` allows edits and basic file ops within the shared subtree.

## Stage 3: Docker + Tailscale (Tailnet-Only)

This stage runs the app in Docker and makes it reachable over Tailscale without publishing any host ports.

### Prereqs

- Docker with Compose v2 (`docker compose`)
- A Tailscale auth key (prefer an ephemeral auth key)
- For multi-user: set `OFFBRAND_DRIVE_SETUP_TOKEN` in `.env` before first start

### Run

1. Create an env file:

```bash
cp .env.example .env
```

2. Edit `.env` and set `TS_AUTHKEY`.

3. Start the stack:

```bash
docker compose up -d
```

### Access Over Tailscale

Find the tailnet IP of the `tailscale` container and browse to port 8080:

```bash
docker compose exec tailscale tailscale ip -4
```

Then open:

`http://<tailscale-ip>:8080/`

### Persistence

Uploaded files are stored in the `offbrand_data` named volume mounted at `/data` in the app container.

### Security Notes

- This stack does not publish ports to the host. Access is expected to be limited by tailnet membership and ACLs.
- For multi-user, create the first admin at `/setup`, then create users in `/admin`.
- The Tailscale container in `compose.yml` uses kernel-mode networking (`/dev/net/tun` + `NET_ADMIN`). If your environment does not support that (common on Docker Desktop), use the userspace override:

```bash
docker compose -f compose.yml -f compose.desktop.yml up -d
```
