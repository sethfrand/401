const { readFileSync } = require("fs");
const { join } = require("path");

let _cache = null;

function loadPolicyFile() {
  if (_cache) return _cache;
  const p = join(__dirname, "provider-policy.json");
  _cache = JSON.parse(readFileSync(p, "utf8"));
  return _cache;
}

function getProviderPolicy(providerId) {
  const id = String(providerId || "");
  if (!id) throw new Error("getProviderPolicy: providerId is required");
  const loaded = loadPolicyFile();
  const p = (loaded.providers || []).find((pp) => pp.id === id);
  if (!p) throw new Error(`Unknown provider policy: ${id}`);
  return p;
}

module.exports = {
  loadPolicyFile,
  getProviderPolicy,
};

