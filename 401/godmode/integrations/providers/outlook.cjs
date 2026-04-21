const { getProviderPolicy } = require("../policy.cjs");
const { mkConnectorAccount } = require("./_shared.cjs");

const policy = getProviderPolicy("outlook");

function evaluateEligibility(_ctx) {
  return { ok: true, code: "eligible" };
}

function connect(ctx) {
  const userId = String(ctx.userId || "");
  if (!userId) throw new Error("connect(outlook): userId is required");
  return {
    ok: true,
    connectorAccount: mkConnectorAccount({
      userId,
      provider: "outlook",
      supportLevel: "supported",
      status: "connected",
      displayName: ctx.displayName || "Outlook",
      address: ctx.address || "me@company.example",
      externalAccountId: ctx.externalAccountId || "ms_user_mock",
      capabilities: policy.capabilities,
    }),
    notes: ["mock_connect_no_oauth"],
  };
}

function disconnect(_ctx) {
  return { ok: true, status: "disconnected", disconnectedAt: new Date().toISOString() };
}

function reconnect(ctx) {
  return connect(ctx);
}

module.exports = { policy, evaluateEligibility, connect, disconnect, reconnect };
