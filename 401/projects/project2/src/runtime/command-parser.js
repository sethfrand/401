function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function parseDeleteLargeFilesTemplate(plan) {
  const commands = plan.plannedCommands ?? [];
  if (plan.intent?.id !== "delete_large_files_in_directory" || commands.length !== 2) {
    return {
      ok: false,
      reason: "unsupported_template"
    };
  }

  const printCommand = String(commands[0].command ?? "");
  const deleteCommand = String(commands[1].command ?? "");

  const printMatch = printCommand.match(/^find\s+(.+)\s+-type\s+f\s+-size\s+(\+\S+)\s+-print$/);
  if (!printMatch) {
    return {
      ok: false,
      reason: "unexpected_preview_command"
    };
  }

  const target = printMatch[1];
  const sizeArg = printMatch[2];
  const expectedDeletePattern = new RegExp(
    `^find\\s+${escapeRegExp(target)}\\s+-type\\s+f\\s+-size\\s+${escapeRegExp(sizeArg)}\\s+-delete$`
  );

  if (!expectedDeletePattern.test(deleteCommand)) {
    return {
      ok: false,
      reason: "unexpected_destructive_command"
    };
  }

  return {
    ok: true,
    operation: "delete_large_files",
    target,
    sizeArg
  };
}
