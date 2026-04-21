import { spawn } from "node:child_process";

export function runFindCommand(args, { captureStdout = true } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn("find", args, {
      shell: false,
      stdio: captureStdout ? ["ignore", "pipe", "pipe"] : ["ignore", "ignore", "pipe"]
    });

    let stdout = "";
    let stderr = "";

    if (captureStdout) {
      child.stdout.on("data", (chunk) => {
        stdout += chunk;
      });
    }

    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code, stdout, stderr });
    });
  });
}
