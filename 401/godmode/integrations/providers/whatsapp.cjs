const { getProviderPolicy } = require("../policy.cjs");
const { mkConnectorAccount, allCapsFalse } = require("./_shared.cjs");

const policy = getProviderPolicy("whatsapp");

function evaluateEligibility(ctx) {
  const accountType = String(ctx.accountType || "personal");
  if (accountType !== "business") {
    return {
      ok: false,
      code: "business_required",
      message:
        "WhatsApp connector requires a WhatsApp Business account (Cloud API). Personal accounts are not supported.",
      requiredAction: "connect_business",
    };
  }
  return { ok: true, code: "eligible" };
}

function connect(ctx) {
  const userId = String(ctx.userId || "");
  if (!userId) throw new Error("connect(whatsapp): userId is required");
  const elig = evaluateEligibility(ctx);
  if (!elig.ok) {
    return {
      ok: false,
      code: elig.code,
      message: elig.message,
      eligibility: elig,
      connectorAccount: mkConnectorAccount({
        userId,
        provider: "whatsapp",
        supportLevel: "limited",
        status: "error",
        displayName: ctx.displayName || "WhatsApp (Business)",
        address: ctx.address,
        externalAccountId: ctx.externalAccountId,
        capabilities: allCapsFalse(),
        errorCode: elig.code,
        errorMessage: elig.message,
      }),
    };
  }

  // In mock mode, business connectors are "pending" by default to reflect verification/onboarding reality.
  return {
    ok: true,
    connectorAccount: mkConnectorAccount({
      userId,
      provider: "whatsapp",
      supportLevel: "limited",
      status: "pending",
      displayName: ctx.displayName || "WhatsApp Business",
      address: ctx.address || "+1-555-0100",
      externalAccountId: ctx.externalAccountId || "waba_mock",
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
