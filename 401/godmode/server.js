#!/usr/bin/env node
/* eslint-disable no-console */
const http = require("http");
const { readFile } = require("fs/promises");
const crypto = require("crypto");
const { extname, join, normalize } = require("path");

const ROOT = __dirname;
const PORT = Number(process.env.PORT || "5173");
const BACKEND_URL = process.env.BACKEND_URL || "";

const { DomainStore } = require("./api/domain-store");
const { ActivityStore } = require("./api/activity-store");
const { handleApi } = require("./api/router");

const store = new DomainStore();
const activity = new ActivityStore();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
};

function isLoopbackAddress(addr) {
  const a = String(addr || "");
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1" || a === "localhost";
}

function safePath(urlPath) {
  const clean = normalize(urlPath)
    .replace(/^(\.\.(\/|\\|$))+/, "")
    .replace(/^[/\\]+/, "");
  return join(ROOT, clean);
}

const STATIC_ALLOWLIST = new Set([
  "index.html",
  "styles.css",
  "app.js",
  "ui.js",
  "state.js",
  "data-client.js",
  "contracts.js",
  "mock-data.js",
  // Backend-owned fallbacks / policies needed by the UI:
  "data/mock-domain.json",
  "integrations/provider-policy.json",
]);

function applyCommonHeaders(res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "geolocation=(), microphone=(), camera=()");
}

function applyCsp(res) {
  // Tighten CSP for a local demo: no inline scripts needed.
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'none'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'none'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
    ].join("; "),
  );
}

function isSafeProxyTarget(target) {
  // Avoid accidentally turning the demo server into an SSRF proxy.
  const host = String(target?.hostname || "");
  return host === "127.0.0.1" || host === "localhost" || host === "::1";
}

const server = http.createServer(async (req, res) => {
  const reqId = crypto.randomBytes(8).toString("hex");
  res.setHeader("X-Request-Id", reqId);
  applyCommonHeaders(res);
  try {
    const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (u.pathname.startsWith("/api/")) {
      // C2: API is served locally from this repo. If you truly want to proxy a separate backend,
      // set `PROXY_API=1` as well as `BACKEND_URL`.
      if (BACKEND_URL && process.env.PROXY_API === "1") {
        const target = new URL(BACKEND_URL);
        if (!isSafeProxyTarget(target) && process.env.ALLOW_PROXY_REMOTE !== "1") {
          res.statusCode = 400;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: "Unsafe BACKEND_URL host; set ALLOW_PROXY_REMOTE=1 to override" }));
          return;
        }
        const isHttps = target.protocol === "https:";
        const lib = isHttps ? require("https") : require("http");
        const proxyReq = lib.request(
          {
            protocol: target.protocol,
            hostname: target.hostname,
            port: target.port || (isHttps ? 443 : 80),
            method: req.method,
            path: u.pathname + u.search,
            headers: { ...req.headers, host: target.host },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res);
          },
        );
        proxyReq.on("error", () => {
          res.statusCode = 502;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error: "BACKEND_URL proxy failed" }));
        });
        req.pipe(proxyReq);
        return;
      }

      await handleApi({ req, res, url: u, store, activity });
      return;
    }

    // Never serve arbitrary files from repo root. This is a local demo server,
    // and broad static serving becomes a footgun even on shared machines.
    const pathname = u.pathname === "/" ? "/index.html" : u.pathname;
    const rel = normalize(pathname).replace(/^[/\\]+/, "");
    if (!STATIC_ALLOWLIST.has(rel)) {
      res.statusCode = 404;
      res.setHeader("Content-Type", "text/plain; charset=utf-8");
      res.end("Not found");
      return;
    }

    const filePath = safePath(`/${rel}`);
    const ext = extname(filePath);
    const buf = await readFile(filePath);
    res.statusCode = 200;
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    applyCsp(res);
    res.end(buf);
  } catch (e) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end("Not found");
  }
});

server.on("error", (err) => {
  console.error("Server failed to start:", (err && err.message) || err);
  console.error("Try a different port via `PORT=7777 node server.js`.");
  process.exitCode = 1;
});

// Keep the default safe: localhost-only unless explicitly overridden.
const HOST =
  process.env.HOST ||
  (process.env.ALLOW_REMOTE === "1" ? "0.0.0.0" : "127.0.0.1");

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;

server.listen(PORT, HOST, () => {
  const advertisedHost = isLoopbackAddress(HOST) ? "127.0.0.1" : HOST;
  console.log(`Godmode Inbox running at http://${advertisedHost}:${PORT}`);
  console.log("Routes are hash-based; open / then navigate in-app.");
  if (!isLoopbackAddress(HOST)) {
    console.log("WARNING: ALLOW_REMOTE=1 exposes a no-auth demo server. Do not use on untrusted networks.");
  }
  if (process.env.ENABLE_DEBUG !== "1") {
    console.log("Debug endpoints disabled (set ENABLE_DEBUG=1 for /api/debug/*).");
  }
});
