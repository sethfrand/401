/* eslint-disable no-console */
const { getProviderPolicy, loadPolicyFile } = require("./policy.cjs");

const gmail = require("./providers/gmail.cjs");
const outlook = require("./providers/outlook.cjs");
const whatsapp = require("./providers/whatsapp.cjs");
const messenger = require("./providers/messenger.cjs");
const imessage = require("./providers/imessage.cjs");

const PROVIDER_MODULES = {
  gmail,
  outlook,
  whatsapp,
  messenger,
  imessage,
};

function loadProviderPolicy() {
  return loadPolicyFile();
}

function getProviderModule(providerId) {
  const mod = PROVIDER_MODULES[String(providerId)];
  if (!mod) throw new Error(`Unknown provider: ${providerId}`);
  return mod;
}

function evaluateEligibility(providerId, ctx) {
  const mod = getProviderModule(providerId);
  return mod.evaluateEligibility(ctx);
}

function connect(providerId, ctx) {
  const mod = getProviderModule(providerId);
  return mod.connect(ctx);
}

function disconnect(providerId, ctx) {
  const mod = getProviderModule(providerId);
  return mod.disconnect(ctx);
}

function reconnect(providerId, ctx) {
  const mod = getProviderModule(providerId);
  return mod.reconnect(ctx);
}

module.exports = {
  loadProviderPolicy,
  getProviderPolicy,
  evaluateEligibility,
  connect,
  disconnect,
  reconnect,
};
