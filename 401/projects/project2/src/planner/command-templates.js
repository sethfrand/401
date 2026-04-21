export const COMMAND_TEMPLATES = {
  delete_large_files_in_directory: "delete_large_files_in_directory_v1"
};

export function buildDeleteLargeFilesCommands(target, findSizeArgument) {
  const base = `find ${target} -type f -size ${findSizeArgument}`;
  return [
    {
      command: `${base} -print`,
      explanation: "Lists files matching the filter so you can review targets.",
      expectedEffect: `Shows files larger than the threshold in ${target}.`,
      destructive: false
    },
    {
      command: `${base} -delete`,
      explanation: "Deletes each matched file permanently.",
      expectedEffect: `Permanently deletes matched files in ${target}.`,
      destructive: true
    }
  ];
}
