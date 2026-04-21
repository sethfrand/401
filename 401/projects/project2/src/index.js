import readline from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { parseIntent } from "./nlp/intent-parser.js";
import { buildPlanPreview } from "./planner/plan-builder.js";
import { executePlan } from "./runtime/execution-engine.js";
import { createExecutionLogger } from "./logging/execution-logger.js";
import { formatExecutionResult, formatPlanForTerminal } from "./ui/terminal-output.js";

export function createPlanFromRequest(userInput) {
  const parsed = parseIntent(userInput);
  return buildPlanPreview(parsed);
}

function parseCliArgs(argv) {
  const flags = new Set();
  const terms = [];

  for (const token of argv) {
    if (token.startsWith("--")) {
      flags.add(token);
    } else {
      terms.push(token);
    }
  }

  const mode = flags.has("--live") ? "live" : "sandbox";
  return {
    mode,
    input: terms.join(" ").trim()
  };
}

async function createPrompt() {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const ask = async (message) => rl.question(`${message}\n> `);
  return {
    ask,
    close: async () => rl.close()
  };
}

export async function runCli(argv = process.argv.slice(2)) {
  const { mode, input } = parseCliArgs(argv);

  if (!input) {
    console.error(
      "Usage: node src/index.js [--sandbox|--live] \"delete files larger than 1GB in /tmp\""
    );
    return 1;
  }

  const plan = createPlanFromRequest(input);
  console.log(formatPlanForTerminal(plan, { mode }));
  console.log("");

  const logger = createExecutionLogger();
  const promptSession = await createPrompt();

  try {
    const result = await executePlan(plan, {
      mode,
      prompt: promptSession.ask,
      logger
    });

    console.log(formatExecutionResult(result, { mode, plan }));
    return result.status === "blocked" ? 1 : 0;
  } catch (error) {
    console.error(`Execution failed: ${error.message}`);
    return 1;
  } finally {
    await promptSession.close();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const exitCode = await runCli();
  process.exit(exitCode);
}
