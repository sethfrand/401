#!/usr/bin/env node
/* eslint-disable no-console */
const { readFileSync } = require("fs");
const { join } = require("path");
const integrations = require("./index.cjs");

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function main() {
  const jsonPath = join(__dirname, "provider-policy.json");
  const raw = JSON.parse(readFileSync(jsonPath, "utf8"));
  const loaded = integrations.loadProviderPolicy();

  assert(raw.version === loaded.version, "policy json load mismatch");

  const ids = loaded.providers.map((p) => p.id);
  const uniq = new Set(ids);
  assert(ids.length === uniq.size, "duplicate provider ids in policy json");

  const expected = ["gmail", "outlook", "whatsapp", "messenger", "imessage"];
  assert(
    expected.every((id) => uniq.has(id)),
    `missing provider(s): expected ${expected.join(", ")}`,
  );

  assert(loaded.vocabulary && typeof loaded.vocabulary === "object", "missing policy vocabulary");
  assert(
    Array.isArray(loaded.vocabulary.connectorStatuses) &&
      loaded.vocabulary.connectorStatuses.includes("connected"),
    "invalid connectorStatuses vocabulary",
  );
  assert(
    loaded.vocabulary.eligibilityCodes &&
      typeof loaded.vocabulary.eligibilityCodes === "object" &&
      loaded.vocabulary.eligibilityCodes.bridge_required,
    "invalid eligibilityCodes vocabulary",
  );

  for (const id of expected) {
    const pol = integrations.getProviderPolicy(id);
    assert(pol.id === id, `policy mismatch for ${id}`);
    assert(typeof pol.label === "string" && pol.label.length > 0, `missing label for ${id}`);
    assert(typeof pol.connectMethod === "string" && pol.connectMethod.length > 0, `missing connectMethod for ${id}`);
    assert(typeof pol.supportLevel === "string" && pol.supportLevel.length > 0, `missing supportLevel for ${id}`);
    assert(pol.capabilities && typeof pol.capabilities === "object", `missing capabilities for ${id}`);
    for (const k of ["read_history", "realtime_hints", "send", "attachments", "search", "webhooks"]) {
      assert(typeof pol.capabilities[k] === "boolean", `capabilities.${k} must be boolean for ${id}`);
    }
    assert(pol.gating && typeof pol.gating === "object", `missing gating for ${id}`);
    assert(Array.isArray(pol.prerequisites), `missing prerequisites for ${id}`);
    assert(pol.consent && typeof pol.consent === "object", `missing consent for ${id}`);
    assert(Array.isArray(pol.limitations), `missing limitations for ${id}`);
    assert(pol.readiness && typeof pol.readiness === "object", `missing readiness for ${id}`);
    assert(typeof pol.readiness.mock === "boolean", `readiness.mock must be boolean for ${id}`);
    assert(pol.ui && typeof pol.ui === "object" && pol.ui.statusLabels, `missing ui.statusLabels for ${id}`);

    // Provider module behavior sanity: should not throw and should return an ok boolean.
    const elig = integrations.evaluateEligibility(id, { accountType: "personal", bridgePaired: false });
    assert(typeof elig.ok === "boolean", `eligibility ok must be boolean for ${id}`);
    if (!elig.ok) {
      assert(typeof elig.code === "string" && elig.code.length > 0, `eligibility code missing for ${id}`);
      assert(typeof elig.message === "string" && elig.message.length > 0, `eligibility message missing for ${id}`);
      assert(loaded.vocabulary.eligibilityCodes[elig.code], `unknown eligibility code ${elig.code} for ${id}`);
    }

    const connectResult = integrations.connect(id, {
      userId: "validate_user",
      accountType: "business",
      bridgePaired: true,
    });
    assert(typeof connectResult.ok === "boolean", `connect ok must be boolean for ${id}`);
  }

  console.log("OK: integrations policy validated");
}

main();
