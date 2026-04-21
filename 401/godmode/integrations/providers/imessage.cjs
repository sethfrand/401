const { getProviderPolicy } = require("../policy.cjs");
const { mkConnectorAccount, allCapsFalse } = require("./_shared.cjs");

const policy = getProviderPolicy("imessage");

function evaluateEligibility(ctx) {
  const bridgePaired = Boolean(ctx.bridgePaired);
  if (!bridgePaired) {
    return {
      ok: false,
      code: "bridge_required",
      message: "iMessage requires a user-controlled device bridge. In C2 mock mode, you can mark it paired but capabilities remain disabled.",
      requiredAction: "pair_bridge",
    };
  }
  return { ok: true, code: "eligible" };
}

function connect(ctx) {
  const userId = String(ctx.userId || "");
  if (!userId) throw new Error("connect(imessage): userId is required");

  const bridgePaired = Boolean(ctx.bridgePaired);
  if (!bridgePaired) {
    const m = evaluateEligibility({ bridgePaired: false });
    return {
      ok: false,
      code: m.code,
      message: m.message,
      eligibility: m,
      connectorAccount: mkConnectorAccount({
        userId,
        provider: "imessage",
        supportLevel: "bridge",
        status: "pending",
        displayName: ctx.displayName || "iMessage (Bridge)",
        address: ctx.address,
        externalAccountId: ctx.externalAccountId,
        capabilities: allCapsFalse(),
      }),
    };
  }

  // Paired bridge, but no real capabilities until a bridge exists. Keep capabilities false.
  return {
    ok: true,
    connectorAccount: mkConnectorAccount({
      userId,
      provider: "imessage",
      supportLevel: "bridge",
      status: "pending",
      displayName: ctx.displayName || "iMessage (Bridge Paired)",
      address: ctx.address || "device:mock",
      externalAccountId: ctx.externalAccountId || "bridge_device_mock",
      capabilities: policy.capabilities,
    }),
    notes: ["mock_bridge_paired_capabilities_disabled"],
    eligibility: evaluateEligibility({ bridgePaired: true }),
  };
}

function disconnect(_ctx) {
  return { ok: true, status: "disconnected", disconnectedAt: new Date().toISOString() };
}

function reconnect(ctx) {
  return connect(ctx);
}

module.exports = { policy, evaluateEligibility, connect, disconnect, reconnect };
