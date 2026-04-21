import { Providers as LegacyProviders, defaultState as legacyDefaultState } from "./mock-data.js";
import { setState, getState } from "./state.js";

/** @typedef {"api"|"mock-domain"|"legacy-mock"} DomainSourceKind */

/** @type {{kind: DomainSourceKind, detail: string}} */
let _source = { kind: "legacy-mock", detail: "legacy mock" };

/** @type {{loading:boolean, error:string|null}} */
let _meta = { loading: false, error: null };

/** @type {Record<string, any>} */
let _connectorsByProvider = {};
/** @type {any[]} */
let _conversations = [];
/** @type {Record<string, any[]>} */
let _messagesByConversationId = {};
/** @type {any[]} */
let _activity = [];

/** @type {{loaded:boolean, providersById: Record<string, any>}} */
let _policy = { loaded: false, providersById: {} };

/** @type {Set<() => void>} */
const _subs = new Set();

function emit() {
  for (const fn of _subs) fn();
}

export function subscribeDomain(fn) {
  _subs.add(fn);
  return () => _subs.delete(fn);
}

export function getDomain() {
  return {
    source: _source,
    meta: _meta,
    policy: _policy,
    connectorsByProvider: _connectorsByProvider,
    conversations: _conversations,
    messagesByConversationId: _messagesByConversationId,
    activity: _activity,
  };
}

function ms(s) {
  return new Date(String(s)).getTime();
}

async function fetchJson(url, { timeoutMs = 700 } = {}) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: ac.signal,
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      const err = new Error(`HTTP ${res.status} for ${url}${txt ? `: ${txt.slice(0, 180)}` : ""}`);
      // @ts-ignore
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

function providerFromKey(key) {
  return LegacyProviders[key] || {
    key,
    label: key,
    hue: "rgba(18,18,18,0.35)",
    supportLevel: "limited",
    businessOnly: false,
    bridgeRequired: false,
    capabilities: { read: false, send: false, attachments: false, search: false, realtime: "unknown" },
    honestNote: "",
  };
}

function computeActionability(providerKey, supportLevel) {
  if (providerKey === "imessage") return "bridge-required";
  if (supportLevel === "limited") return "business-only";
  return "reply-here";
}

function normalizeFromMockDomain(doc) {
  const providers = new Map(doc.providers.map((p) => [p.id, p]));
  const syncByAcct = new Map(doc.syncStates.map((s) => [s.connectorAccountId, s]));
  const partsById = new Map(doc.participants.map((p) => [p.id, p]));
  const msgsByConv = new Map();
  for (const m of doc.messages) {
    const arr = msgsByConv.get(m.conversationId) || [];
    arr.push(m);
    msgsByConv.set(m.conversationId, arr);
  }

  const connectorsByProvider = {};
  for (const acct of doc.connectorAccounts) {
    const p = providers.get(acct.provider);
    const sync = syncByAcct.get(acct.id);
    connectorsByProvider[acct.provider] = {
      provider: acct.provider,
      status: acct.status,
      display: acct.address || acct.displayName || "Connected",
      lastSyncAt: acct.lastSyncAt ? ms(acct.lastSyncAt) : null,
      error: null,
      supportLevel: acct.supportLevel || p?.supportLevel || "limited",
      // Keep the backend key names but map what we can.
      rawCapabilities: acct.capabilities || p?.capabilities || {},
      syncState: sync || null,
      requirementNote: p?.requirementNote || "",
      connectMethod: p?.connectMethod || "unknown",
      label: p?.label || acct.provider,
    };
  }

  const conversations = doc.conversations
    .map((c) => {
      const acct = doc.connectorAccounts.find((a) => a.id === c.connectorAccountId);
      const prov = providers.get(acct?.provider || "");
      const msgs = (msgsByConv.get(c.id) || []).slice().sort((a, b) => ms(a.sentAt) - ms(b.sentAt));
      const last = msgs[msgs.length - 1];
      const sender = last ? partsById.get(last.senderParticipantId) : null;
      const snippet = last?.snippet || last?.bodyText || "";
      const participants = doc.participants
        .filter((p) => p.conversationId === c.id)
        .map((p) => p.displayName || p.address || "Unknown");
      return {
        id: c.id,
        provider: acct?.provider || "unknown",
        connectorAccountId: c.connectorAccountId,
        title: c.title || "(no subject)",
        snippet: snippet.slice(0, 140),
        participants: participants.length ? participants : [sender?.displayName || "Unknown"],
        lastMessageAt: c.lastMessageAt ? ms(c.lastMessageAt) : last?.sentAt ? ms(last.sentAt) : Date.now(),
        unread: Number(c.unreadCount || 0) > 0,
        actionability: computeActionability(acct?.provider, acct?.supportLevel || prov?.supportLevel),
      };
    })
    .sort((a, b) => b.lastMessageAt - a.lastMessageAt);

  const messagesByConversationId = {};
  for (const conv of conversations) {
    const msgs = (msgsByConv.get(conv.id) || []).slice().sort((a, b) => ms(a.sentAt) - ms(b.sentAt));
    messagesByConversationId[conv.id] = msgs.map((m) => {
      const sender = partsById.get(m.senderParticipantId);
      return {
        id: m.id,
        at: ms(m.sentAt),
        who: sender?.displayName || sender?.address || "Unknown",
        direction: m.direction,
        text: m.bodyText || m.snippet || "",
        hasAttachments: !!m.hasAttachments,
      };
    });
  }

  const activity = [];
  for (const acct of doc.connectorAccounts) {
    const p = providers.get(acct.provider);
    const sync = syncByAcct.get(acct.id);
    const at = sync?.lastSuccessfulSyncAt ? ms(sync.lastSuccessfulSyncAt) : acct.lastSyncAt ? ms(acct.lastSyncAt) : Date.now();
    const note = p?.supportLevel === "supported"
      ? "Direct connector (API-backed in C2)."
      : p?.supportLevel === "limited"
        ? "Business-only connector (requires eligibility)."
        : "Bridge/placeholder connector.";
    activity.push({
      id: `a_${acct.id}`,
      at,
      level: "info",
      text: `${p?.label || acct.provider}: ${acct.status}. ${note}`,
    });
  }
  activity.sort((a, b) => b.at - a.at);

  return { connectorsByProvider, conversations, messagesByConversationId, activity };
}

async function tryLoadApi() {
  await fetchJson("/api/health", { timeoutMs: 500 });
  // Minimal contract from docs/api-contract.md
  const connectors = await fetchJson("/api/connectors", { timeoutMs: 900 });
  const conversations = await fetchJson("/api/conversations?limit=60", { timeoutMs: 900 });
  let activity = null;
  try {
    activity = await fetchJson("/api/activity", { timeoutMs: 900 });
  } catch {
    activity = null;
  }

  // The API contract in docs returns arrays; normalize lightly without guessing too hard.
  const connectorsByProvider = {};
  for (const c of connectors) connectorsByProvider[c.provider] = c;

  return {
    connectorsByProvider,
    conversations,
    messagesByConversationId: {},
    activity: Array.isArray(activity) ? activity : [],
  };
}

export async function refreshDomain() {
  _meta = { loading: true, error: null };
  emit();

  // If API is present and usable, prefer it. If it is present but auth-blocked,
  // fall back to mock-domain so the UI still runs.
  try {
    const api = await tryLoadApi();
    _source = { kind: "api", detail: "GET /api/*" };
    _connectorsByProvider = api.connectorsByProvider;
    _conversations = api.conversations;
    _messagesByConversationId = api.messagesByConversationId;
    _activity = api.activity;
    await refreshPolicy().catch(() => {});
    _meta = { loading: false, error: null };
    emit();
    return;
  } catch (e) {
    const msg = String(e?.message || e);
    const status = e?.status;
    // If the API exists but is forbidden, keep the error string for display.
    if (status === 401 || status === 403) {
      _meta = { loading: true, error: msg };
      emit();
    }
  }

  try {
    const doc = await fetchJson("/data/mock-domain.json", { timeoutMs: 700 });
    const norm = normalizeFromMockDomain(doc);
    _source = { kind: "mock-domain", detail: "data/mock-domain.json" };
    _connectorsByProvider = norm.connectorsByProvider;
    _conversations = norm.conversations;
    _messagesByConversationId = norm.messagesByConversationId;
    _activity = norm.activity;
    await refreshPolicy().catch(() => {});
    _meta = { loading: false, error: null };
    emit();
    // Nudge UI selection if needed.
    setState((st) => {
      if (!st.ui?.inbox) return st;
      if (!st.ui.inbox.selectedConversationId && norm.conversations[0]) st.ui.inbox.selectedConversationId = norm.conversations[0].id;
      return st;
    });
    return;
  } catch (e) {
    // Fall back to legacy UI mock.
    const legacy = legacyDefaultState();
    _source = { kind: "legacy-mock", detail: "mock-data.js" };
    _connectorsByProvider = legacy.connections;
    _conversations = legacy.conversations;
    _messagesByConversationId = legacy.messages;
    _activity = legacy.activity;
    await refreshPolicy().catch(() => {});
    _meta = { loading: false, error: String(e?.message || e) };
    emit();
  }
}

export async function loadConversationMessages(conversationId) {
  const d = getDomain();
  if (d.source.kind === "api") {
    // Lazy-load messages for a conversation from API if available.
    try {
      const msgs = await fetchJson(`/api/conversations/${encodeURIComponent(conversationId)}/messages?limit=80`, { timeoutMs: 900 });
      _messagesByConversationId = { ..._messagesByConversationId, [conversationId]: msgs };
      emit();
      return msgs;
    } catch {
      // ignore; keep existing
    }
  }
  return _messagesByConversationId[conversationId] || [];
}

export async function searchMessages({ q, provider = "", connectorAccountId = "" }) {
  const d = getDomain();
  if (d.source.kind === "api") {
    const u = new URL("/api/search/messages", location.origin);
    if (q) u.searchParams.set("q", q);
    if (provider && provider !== "all") u.searchParams.set("provider", provider);
    if (connectorAccountId) u.searchParams.set("connectorAccountId", connectorAccountId);
    u.searchParams.set("limit", "80");
    return await fetchJson(u.toString(), { timeoutMs: 900 });
  }
  return null;
}

export async function refreshPolicy() {
  try {
    const pol = await fetchJson("/integrations/provider-policy.json", { timeoutMs: 900 });
    const byId = {};
    for (const p of pol.providers || []) byId[p.id] = p;
    _policy = { loaded: true, providersById: byId };
    emit();
  } catch {
    _policy = { loaded: false, providersById: {} };
    emit();
  }
}
