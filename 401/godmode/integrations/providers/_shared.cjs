function nowIso() {
  return new Date().toISOString();
}

function randomId(prefix) {
  const n = Math.random().toString(16).slice(2);
  return `${prefix}_${Date.now().toString(16)}_${n}`;
}

function baseCapabilities(overrides) {
  return {
    read_history: false,
    realtime_hints: false,
    send: false,
    attachments: false,
    search: false,
    webhooks: false,
    ...overrides,
  };
}

function allCapsFalse() {
  return baseCapabilities({});
}

function mkConnectorAccount({
  userId,
  provider,
  supportLevel,
  status,
  displayName,
  address,
  externalAccountId,
  capabilities,
  errorCode,
  errorMessage,
}) {
  return {
    id: randomId(`acct_${provider}`),
    userId,
    provider,
    status,
    supportLevel,
    capabilities,
    displayName,
    address,
    externalAccountId,
    lastSyncAt: status === "connected" ? nowIso() : undefined,
    errorCode,
    errorMessage,
  };
}

module.exports = {
  allCapsFalse,
  baseCapabilities,
  mkConnectorAccount,
  nowIso,
};

