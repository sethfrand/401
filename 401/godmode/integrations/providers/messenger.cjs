const { getProviderPolicy } = require("../policy.cjs");
const { mkConnectorAccount, allCapsFalse } = require("./_shared.cjs");

const policy = getProviderPolicy("messenger");

function evaluateEligibility(ctx) {
  const accountType = String(ctx.accountType || "personal");
  if (accountType !== "business") {
    return {
      ok: false,
      code: "page_required",
      message: "Messenger connector supports Facebook Page inboxes only. Personal inbox aggregation is not supported.",
      requiredAction: "select_page",
    };
  }
  return { ok: true, code: "eligible" };
}

function connect(ctx) {
  const userId = String(ctx.userId || "");
  if (!userId) throw new Error("connect(messenger): userId is required");
  const elig = evaluateEligibility(ctx);
  if (!elig.ok) {
    return {
      ok: false,
      code: elig.code,
      message: elig.message,
      eligibility: elig,
      connectorAccount: mkConnectorAccount({
        userId,
        provider: "messenger",
        supportLevel: "limited",
        status: "error",
        displayName: ctx.displayName || "Messenger (Page)",
        address: ctx.address,
        externalAccountId: ctx.externalAccountId,
        capabilities: allCapsFalse(),
        errorCode: elig.code,
        errorMessage: elig.message,
      }),
    };
  }

  return {
    ok: true,
    connectorAccount: mkConnectorAccount({
      userId,
      provider: "messenger",
      supportLevel: "limited",
      status: "pending",
      displayName: ctx.displayName || "Messenger (Page)",
      address: ctx.address || "page:mock",
      externalAccountId: ctx.externalAccountId || "page_mock",
      capabilities: policy.capabilities,
    }),
    notes: ["mock_connect_business_gated"],
    eligibility: elig,
  };
}

function disconnect(_ctx) {
  return { ok: true, status: "disconnected", disconnectedAt: new Date().toISOString() };
}

function reconnect(ctx) {
  return connect(ctx);
}

module.exports = { policy, evaluateEligibility, connect, disconnect, reconnect };
