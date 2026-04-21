/* eslint-disable no-console */
const fs = require("node:fs");
const path = require("node:path");

const here = __dirname;
const datasetPath = path.join(here, "mock-domain.json");

function fail(msg) {
  console.error(`[mock-validate] ERROR: ${msg}`);
  process.exitCode = 1;
}

function assert(condition, msg) {
  if (!condition) fail(msg);
}

function isIsoDateTime(s) {
  return typeof s === "string" && !Number.isNaN(Date.parse(s));
}

const raw = fs.readFileSync(datasetPath, "utf8");
const data = JSON.parse(raw);

assert(typeof data.version === "number", "dataset.version must be a number");
assert(isIsoDateTime(data.generatedAt), "dataset.generatedAt must be ISO datetime");
assert(typeof data.userId === "string", "dataset.userId must be a string");

const providers = new Map(data.providers.map((p) => [p.id, p]));
const connectorAccounts = new Map(data.connectorAccounts.map((a) => [a.id, a]));
const conversations = new Map(data.conversations.map((c) => [c.id, c]));
const participants = new Map(data.participants.map((p) => [p.id, p]));
const messages = new Map(data.messages.map((m) => [m.id, m]));
const attachments = new Map(data.attachments.map((a) => [a.id, a]));

for (const p of data.providers) {
  assert(typeof p.id === "string", "provider.id must be a string");
  assert(typeof p.label === "string", `provider ${p.id} label must be a string`);
  assert(typeof p.connectMethod === "string", `provider ${p.id} connectMethod must be a string`);
  assert(typeof p.supportLevel === "string", `provider ${p.id} supportLevel must be a string`);
  assert(typeof p.requirementNote === "string", `provider ${p.id} requirementNote must be a string`);
  assert(p.capabilities && typeof p.capabilities === "object", `provider ${p.id} capabilities must be an object`);
}

for (const acct of data.connectorAccounts) {
  assert(providers.has(acct.provider), `connectorAccount ${acct.id} refers to unknown provider ${acct.provider}`);
  assert(acct.userId === data.userId, `connectorAccount ${acct.id} userId mismatch`);
  if (acct.lastSyncAt) assert(isIsoDateTime(acct.lastSyncAt), `connectorAccount ${acct.id} lastSyncAt must be ISO`);
}

for (const s of data.syncStates) {
  assert(connectorAccounts.has(s.connectorAccountId), `syncState refers to unknown connectorAccountId ${s.connectorAccountId}`);
  if (s.lastSuccessfulSyncAt) assert(isIsoDateTime(s.lastSuccessfulSyncAt), `syncState ${s.connectorAccountId} lastSuccessfulSyncAt must be ISO`);
  if (s.nextRunAt) assert(isIsoDateTime(s.nextRunAt), `syncState ${s.connectorAccountId} nextRunAt must be ISO`);
}

for (const conv of data.conversations) {
  assert(connectorAccounts.has(conv.connectorAccountId), `conversation ${conv.id} refers to unknown connectorAccountId ${conv.connectorAccountId}`);
  assert(conv.userId === data.userId, `conversation ${conv.id} userId mismatch`);
  assert(isIsoDateTime(conv.lastMessageAt), `conversation ${conv.id} lastMessageAt must be ISO`);
}

for (const part of data.participants) {
  assert(conversations.has(part.conversationId), `participant ${part.id} refers to unknown conversationId ${part.conversationId}`);
  assert(part.userId === data.userId, `participant ${part.id} userId mismatch`);
  assert(typeof part.displayName === "string" && part.displayName.length > 0, `participant ${part.id} displayName required`);
}

for (const msg of data.messages) {
  assert(conversations.has(msg.conversationId), `message ${msg.id} refers to unknown conversationId ${msg.conversationId}`);
  assert(connectorAccounts.has(msg.connectorAccountId), `message ${msg.id} refers to unknown connectorAccountId ${msg.connectorAccountId}`);
  assert(msg.userId === data.userId, `message ${msg.id} userId mismatch`);
  assert(isIsoDateTime(msg.sentAt), `message ${msg.id} sentAt must be ISO`);
  if (msg.senderParticipantId) {
    assert(participants.has(msg.senderParticipantId), `message ${msg.id} refers to unknown senderParticipantId ${msg.senderParticipantId}`);
  }
  const conv = conversations.get(msg.conversationId);
  if (conv) {
    assert(conv.connectorAccountId === msg.connectorAccountId, `message ${msg.id} connectorAccountId does not match conversation ${conv.id}`);
  }
}

for (const att of data.attachments) {
  assert(messages.has(att.messageId), `attachment ${att.id} refers to unknown messageId ${att.messageId}`);
  assert(att.userId === data.userId, `attachment ${att.id} userId mismatch`);
  assert(typeof att.filename === "string" && att.filename.length > 0, `attachment ${att.id} filename required`);
  assert(typeof att.mimeType === "string" && att.mimeType.length > 0, `attachment ${att.id} mimeType required`);
}

if (process.exitCode === 1) {
  console.error("[mock-validate] FAILED");
} else {
  console.log("[mock-validate] OK");
  console.log(
    `[mock-validate] providers=${providers.size} accounts=${connectorAccounts.size} conversations=${conversations.size} messages=${messages.size} attachments=${attachments.size}`,
  );
}

