const { sendJson, sendError, readJson } = require("./http");
const { buildConnectorViews, buildConversationViews, buildMessageViews } = require("./views");

const integrations = require("../integrations/index.cjs");

function isLoopbackAddress(addr) {
  const a = String(addr || "");
  return a === "127.0.0.1" || a === "::1" || a === "::ffff:127.0.0.1";
}

function isLoopbackReq(req) {
  // This server is intended for localhost-only use. If it's ever proxied,
  // we still require the TCP peer to be loopback for debug endpoints.
  return isLoopbackAddress(req?.socket?.remoteAddress);
}

function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k];
  return out;
}

function safeStr(s, max = 4000) {
  return String(s || "").slice(0, max);
}

function parseQuery(u) {
  return {
    q: u.searchParams.get("q") || "",
    provider: u.searchParams.get("provider") || "",
    connectorAccountId: u.searchParams.get("connectorAccountId") || "",
    cursor: u.searchParams.get("cursor") || "",
    limit: u.searchParams.get("limit") || "",
  };
}

function matchPath(pathname, pattern) {
  const a = pathname.split("/").filter(Boolean);
  const b = pattern.split("/").filter(Boolean);
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < b.length; i++) {
    const seg = b[i];
    if (seg.startsWith(":")) params[seg.slice(1)] = decodeURIComponent(a[i]);
    else if (seg !== a[i]) return null;
  }
  return params;
}

async function handleApi({ req, res, url, store, activity }) {
  const { pathname } = url;
  const method = String(req.method || "GET").toUpperCase();

  if (method === "GET" && pathname === "/api/health") {
    // Keep the legacy shape (ok/now) for existing clients, but include
    // extra fields that make local debugging easier.
    return sendJson(res, 200, {
      ok: true,
      now: new Date().toISOString(),
      loopback: isLoopbackReq(req),
      pid: process.pid,
      uptimeSec: Math.round(process.uptime()),
    });
  }

  if (method === "GET" && pathname === "/api/connectors") {
    const ds = await store.getDataset();
    const connectors = buildConnectorViews(ds);
    return sendJson(res, 200, connectors);
  }

  if (method === "POST") {
    const start = matchPath(pathname, "/api/connectors/:provider/start");
    if (start) {
      const providerId = String(start.provider || "");
      const ds = await store.getDataset();
      const ctx = { userId: ds.userId };
      // Optional client-provided eligibility hints (business vs personal, bridge paired).
      let body = null;
      try {
        body = await readJson(req).catch(() => null);
      } catch {
        body = null;
      }
      const hint = body && typeof body === "object" ? body : {};
      // Demo-friendly defaults for C2 mock mode:
      // - WhatsApp/Messenger are business connectors; treat "start" as "simulate business connect"
      //   unless the caller explicitly supplies a different accountType.
      // - iMessage requires an explicit bridge pairing signal; default stays unpaired.
      if ((providerId === "whatsapp" || providerId === "messenger") && !("accountType" in hint)) {
        hint.accountType = "business";
      }
      const elig = integrations.evaluateEligibility(providerId, hint);
      const result = integrations.connect(providerId, { ...ctx, ...hint });

      // Apply result conservatively onto the existing connector account for this provider.
      const patch = {
        status: result?.connectorAccount?.status || (elig.ok ? "pending" : "error"),
        displayName: result?.connectorAccount?.displayName,
        address: result?.connectorAccount?.address,
        externalAccountId: result?.connectorAccount?.externalAccountId,
        capabilities: result?.connectorAccount?.capabilities,
        supportLevel: result?.connectorAccount?.supportLevel,
        errorCode: result?.connectorAccount?.errorCode || (!elig.ok ? elig.code : undefined),
        errorMessage: result?.connectorAccount?.errorMessage || (!elig.ok ? elig.message : undefined),
        lastSyncAt: result?.ok ? new Date().toISOString() : undefined,
      };

      await store.setConnectorStatusByProvider(providerId, patch);
      await activity.append({
        level: result?.ok ? "info" : "warn",
        text: result?.ok
          ? `Started connect flow for ${providerId} (mock).`
          : `Connect blocked for ${providerId}: ${safeStr(result?.message || elig.message || "not eligible")}`,
      });

      return sendJson(res, 200, {
        ok: !!result?.ok,
        provider: providerId,
        eligibility: elig,
        notes: result?.notes || [],
        message: result?.message || null,
      });
    }

    const disc = matchPath(pathname, "/api/connectors/:id/disconnect");
    if (disc) {
      const connectorId = String(disc.id || "");
      const ds = await store.getDataset();
      const acct = ds.connectorAccounts.find((a) => a.id === connectorId || a.provider === connectorId);
      if (!acct) return sendError(res, 404, "Connector not found");
      const providerId = acct.provider;
      const result = integrations.disconnect(providerId, { userId: ds.userId });

      await store.setConnectorStatusByProvider(providerId, {
        status: "disconnected",
        lastSyncAt: undefined,
        errorCode: undefined,
        errorMessage: undefined,
      });
      await activity.append({ level: "warn", text: `Disconnected ${providerId}.` });

      return sendJson(res, 200, { ok: !!result?.ok, provider: providerId, status: "disconnected" });
    }
  }

  if (method === "GET" && pathname === "/api/conversations") {
    const q = parseQuery(url);
    const page = await store.listConversations({
      q: q.q,
      connectorAccountId: q.connectorAccountId || "",
      provider: q.provider || "",
      cursor: q.cursor || "",
      limit: q.limit || "",
    });
    const ds = await store.getDataset();
    // Build full view then apply paging order from the page items.
    const allViews = buildConversationViews(ds);
    const viewsById = new Map(allViews.map((v) => [v.id, v]));
    const items = page.items.map((c) => viewsById.get(c.id)).filter(Boolean);
    res.setHeader("X-Next-Cursor", page.nextCursor || "");
    return sendJson(res, 200, items);
  }

  {
    const params = matchPath(pathname, "/api/conversations/:id/messages");
    if (method === "GET" && params) {
      const conversationId = String(params.id || "");
      const page = await store.listMessages({ conversationId, cursor: url.searchParams.get("cursor") || "", limit: url.searchParams.get("limit") || "" });
      const ds = await store.getDataset();
      const views = buildMessageViews(ds, conversationId, { cursorItems: page.items });
      res.setHeader("X-Next-Cursor", page.nextCursor || "");
      return sendJson(res, 200, views);
    }
    if (method === "POST" && params) {
      const conversationId = String(params.id || "");
      let body = null;
      try {
        body = await readJson(req);
      } catch (e) {
        const code = e && e.code === "BODY_TOO_LARGE" ? 413 : 400;
        return sendError(res, code, "Invalid JSON body");
      }
      const bodyText = body && typeof body === "object" ? safeStr(body.bodyText || body.text || "") : "";
      if (!bodyText.trim()) return sendError(res, 400, "bodyText is required");

      try {
        await store.addOutboundMessage({ conversationId, bodyText });
      } catch (e) {
        const code = e?.code || "";
        if (code === "NOT_CONNECTED") return sendError(res, 409, "Connector not connected");
        if (code === "SEND_UNSUPPORTED") return sendError(res, 409, "Send unsupported for this connector");
        return sendError(res, 404, "Conversation not found");
      }

      await activity.append({ level: "info", text: "Outbound message created (local mock)." });
      return sendJson(res, 201, { ok: true });
    }
  }

  if (method === "GET" && pathname === "/api/search/messages") {
    // For now, reuse conversation/message filtering via the domain store:
    const q = parseQuery(url);
    const ds = await store.getDataset();
    const provider = q.provider || "";
    const connectorAccountId = q.connectorAccountId || "";
    const ql = String(q.q || "").trim().toLowerCase();
    const limit = Math.max(1, Math.min(200, Number(q.limit) || 60));

    const convViews = buildConversationViews(ds);
    const convById = new Map(convViews.map((c) => [c.id, c]));
    const results = [];
    for (const m of ds.messages) {
      if (connectorAccountId && m.connectorAccountId !== connectorAccountId) continue;
      const conv = convById.get(m.conversationId);
      if (!conv) continue;
      if (provider && conv.provider !== provider) continue;
      const txt = String(m.bodyText || m.snippet || "").toLowerCase();
      if (ql && !txt.includes(ql)) continue;
      results.push({
        conversationId: m.conversationId,
        provider: conv.provider,
        messageId: m.id,
        at: new Date(m.sentAt).getTime(),
        snippet: String(m.bodyText || m.snippet || "").slice(0, 200),
      });
      if (results.length >= limit) break;
    }
    return sendJson(res, 200, results);
  }

  if (method === "GET" && pathname === "/api/activity") {
    const events = await activity.list();
    return sendJson(res, 200, events);
  }

  if (method === "GET" && pathname === "/api/debug/domain") {
    if (process.env.ENABLE_DEBUG !== "1" || !isLoopbackReq(req)) {
      return sendError(res, 404, "Not found");
    }
    const ds = await store.snapshot();
    return sendJson(res, 200, pick(ds, ["version", "generatedAt", "userId", "providers", "connectorAccounts", "syncStates", "conversations", "participants", "messages", "attachments"]));
  }

  return sendError(res, 404, "Not found");
}

module.exports = { handleApi };
