const { getProviderPolicy } = require("../policy.cjs");
const { mkConnectorAccount } = require("./_shared.cjs");

const policy = getProviderPolicy("gmail");

function evaluateEligibility(_ctx) {
  return { ok: true, code: "eligible" };
}

function connect(ctx) {
  const userId = String(ctx.userId || "");
  if (!userId) throw new Error("connect(gmail): userId is required");
  return {
    ok: true,
    connectorAccount: mkConnectorAccount({
      userId,
      provider: "gmail",
      supportLevel: "supported",
      status: "connected",
      displayName: ctx.displayName || "Gmail",
      address: ctx.address || "me@gmail.example",
      externalAccountId: ctx.externalAccountId || "google_user_mock",
      capabilities: policy.capabilities,
    }),
    notes: ["mock_connect_no_oauth"],
  };
}

function disconnect(ctx) {
  return { ok: true, status: "disconnected", disconnectedAt: new Date().toISOString() };
}

function reconnect(ctx) {
  // For mock mode, reconnect is just connect again.
  return connect(ctx);
}

module.exports = { policy, evaluateEligibility, connect, disconnect, reconnect };
