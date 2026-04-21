const { existsSync } = require("fs");
const { join } = require("path");

const { readJsonFile, writeJsonFileAtomic } = require("./fs");

const DATA_DIR = join(__dirname, "..", "data");
const BASE_PATH = join(DATA_DIR, "mock-domain.json");
const RUNTIME_PATH = join(DATA_DIR, "runtime-domain.json");

function nowIso() {
  return new Date().toISOString();
}

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function buildIndexes(ds) {
  const providersById = new Map(ds.providers.map((p) => [p.id, p]));
  const connectorById = new Map(ds.connectorAccounts.map((a) => [a.id, a]));
  const connectorByProvider = new Map(ds.connectorAccounts.map((a) => [a.provider, a]));
  const syncByConnectorId = new Map(ds.syncStates.map((s) => [s.connectorAccountId, s]));
  const convById = new Map(ds.conversations.map((c) => [c.id, c]));

  const participantsByConvId = new Map();
  for (const p of ds.participants) {
    const arr = participantsByConvId.get(p.conversationId) || [];
    arr.push(p);
    participantsByConvId.set(p.conversationId, arr);
  }

  const messagesByConvId = new Map();
  for (const m of ds.messages) {
    const arr = messagesByConvId.get(m.conversationId) || [];
    arr.push(m);
    messagesByConvId.set(m.conversationId, arr);
  }

  const attachmentsByMessageId = new Map();
  for (const a of ds.attachments) {
    const arr = attachmentsByMessageId.get(a.messageId) || [];
    arr.push(a);
    attachmentsByMessageId.set(a.messageId, arr);
  }

  return {
    providersById,
    connectorById,
    connectorByProvider,
    syncByConnectorId,
    convById,
    participantsByConvId,
    messagesByConvId,
    attachmentsByMessageId,
  };
}

function ensureDatasetShape(ds) {
  if (!ds || typeof ds !== "object") throw new Error("Invalid dataset");
  if (!Array.isArray(ds.providers)) throw new Error("Invalid dataset.providers");
  if (!Array.isArray(ds.connectorAccounts)) throw new Error("Invalid dataset.connectorAccounts");
  if (!Array.isArray(ds.conversations)) throw new Error("Invalid dataset.conversations");
  if (!Array.isArray(ds.messages)) throw new Error("Invalid dataset.messages");
  if (!Array.isArray(ds.participants)) throw new Error("Invalid dataset.participants");
  if (!Array.isArray(ds.attachments)) throw new Error("Invalid dataset.attachments");
  if (!Array.isArray(ds.syncStates)) throw new Error("Invalid dataset.syncStates");
  if (!ds.userId) throw new Error("Invalid dataset.userId");
  return ds;
}

function mkId(prefix) {
  const rnd = Math.random().toString(16).slice(2, 10);
  return `${prefix}_${Date.now().toString(16)}_${rnd}`;
}

function paginate(items, { cursor, limit = 60 } = {}) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 60));
  const offset = cursor ? Math.max(0, Number(cursor) || 0) : 0;
  const slice = items.slice(offset, offset + safeLimit);
  const nextOffset = offset + slice.length;
  const nextCursor = nextOffset < items.length ? String(nextOffset) : null;
  return { items: slice, nextCursor };
}

class DomainStore {
  constructor() {
    this._loaded = false;
    this._dataset = null;
    this._indexes = null;
  }

  async _loadOnce() {
    if (this._loaded) return;
    const base = ensureDatasetShape(await readJsonFile(BASE_PATH));
    let ds = base;
    if (existsSync(RUNTIME_PATH)) {
      ds = ensureDatasetShape(await readJsonFile(RUNTIME_PATH));
    }
    this._dataset = clone(ds);
    this._indexes = buildIndexes(this._dataset);
    this._loaded = true;
  }

  async getDataset() {
    await this._loadOnce();
    return this._dataset;
  }

  async snapshot() {
    await this._loadOnce();
    return clone(this._dataset);
  }

  async persist() {
    await this._loadOnce();
    // Atomic write avoids corrupting runtime JSON if the process is interrupted.
    await writeJsonFileAtomic(RUNTIME_PATH, this._dataset, { mode: 0o600 });
  }

  async mutate(fn) {
    await this._loadOnce();
    fn(this._dataset, this._indexes);
    // Keep these fields coherent for debugging.
    this._dataset.generatedAt = nowIso();
    this._indexes = buildIndexes(this._dataset);
    await this.persist();
  }

  async setConnectorStatusByProvider(providerId, patch) {
    await this.mutate((ds, idx) => {
      const acct = idx.connectorByProvider.get(providerId);
      if (!acct) throw new Error(`Unknown provider connector: ${providerId}`);
      Object.assign(acct, patch);

      const sync = idx.syncByConnectorId.get(acct.id);
      if (sync) {
        if (patch.status === "connected") {
          sync.status = "idle";
          sync.lastSuccessfulSyncAt = patch.lastSyncAt || nowIso();
          sync.lastError = undefined;
        } else if (patch.status === "disconnected") {
          sync.status = "idle";
          sync.inFlightJobType = undefined;
          sync.nextRunAt = undefined;
          sync.lastError = undefined;
        } else if (patch.status === "error") {
          sync.status = "error";
          sync.lastError = patch.errorMessage || patch.errorCode || "error";
        } else if (patch.status === "pending") {
          sync.status = "degraded";
        }
      }
    });
  }

  async addOutboundMessage({ conversationId, bodyText }) {
    await this.mutate((ds, idx) => {
      const conv = idx.convById.get(conversationId);
      if (!conv) throw new Error("Conversation not found");
      const acct = idx.connectorById.get(conv.connectorAccountId);
      if (!acct) throw new Error("Connector account not found");

      const provider = idx.providersById.get(acct.provider);
      const caps = acct.capabilities || provider?.capabilities || {};
      if (acct.status !== "connected") {
        const err = new Error("Connector is not connected");
        err.code = "NOT_CONNECTED";
        throw err;
      }
      if (caps.send !== true) {
        const err = new Error("Send is not supported for this connector");
        err.code = "SEND_UNSUPPORTED";
        throw err;
      }

      const self = (idx.participantsByConvId.get(conversationId) || []).find((p) => p.isSelf);
      const msg = {
        id: mkId("msg"),
        userId: ds.userId,
        conversationId,
        connectorAccountId: acct.id,
        providerMessageId: mkId("local"),
        direction: "out",
        status: "pending",
        sentAt: nowIso(),
        snippet: String(bodyText || "").slice(0, 160),
        bodyText: String(bodyText || ""),
        hasAttachments: false,
        senderParticipantId: self ? self.id : undefined,
        metadata: { localOnly: true },
      };
      ds.messages.push(msg);

      conv.lastMessageAt = msg.sentAt;
      conv.unreadCount = 0;
    });
  }

  async listConversations({ q, connectorAccountId, provider, cursor, limit } = {}) {
    const ds = await this.getDataset();
    const idx = buildIndexes(ds);

    const ql = String(q || "").trim().toLowerCase();
    const filtered = ds.conversations
      .filter((c) => (connectorAccountId ? c.connectorAccountId === connectorAccountId : true))
      .filter((c) => {
        if (!provider) return true;
        const acct = idx.connectorById.get(c.connectorAccountId);
        return acct?.provider === provider;
      })
      .filter((c) => {
        if (!ql) return true;
        const title = String(c.title || "").toLowerCase();
        if (title.includes(ql)) return true;
        const msgs = idx.messagesByConvId.get(c.id) || [];
        return msgs.some((m) => String(m.bodyText || m.snippet || "").toLowerCase().includes(ql));
      })
      .slice()
      .sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());

    return paginate(filtered, { cursor, limit });
  }

  async listMessages({ conversationId, cursor, limit } = {}) {
    const ds = await this.getDataset();
    const idx = buildIndexes(ds);
    const msgs = (idx.messagesByConvId.get(conversationId) || []).slice();
    msgs.sort((a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime());
    return paginate(msgs, { cursor, limit });
  }
}

module.exports = {
  DomainStore,
  paths: { BASE_PATH, RUNTIME_PATH },
  nowIso,
};
