import test from "node:test";
import assert from "node:assert/strict";
import { formatExecutionResult } from "../../src/ui/terminal-output.js";

test("includes partial-scan warning details for simulated results", () => {
  const message = formatExecutionResult(
    {
      status: "simulated",
      target: "/tmp/demo",
      fileCount: 1,
      bytesDisplay: "0.01 GB",
      matchedFiles: ["/tmp/demo/large.bin"],
      partialScanError: true,
      scanWarnings: ["find: /tmp/demo/private: Permission denied"]
    },
    {
      mode: "sandbox",
      plan: { risk: { level: "high" } }
    }
  );

  assert.match(message, /Warning: Scan completed with non-fatal find errors/i);
  assert.match(message, /Permission denied/);
});
