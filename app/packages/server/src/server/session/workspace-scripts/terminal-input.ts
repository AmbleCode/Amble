interface WorkspaceScriptInput {
  command: string;
  service: boolean;
  platform?: NodeJS.Platform;
}

export function workspaceScriptInput({
  command,
  service,
  platform = process.platform,
}: WorkspaceScriptInput): string {
  // cmd's exit without an argument preserves the preceding command's exit code.
  // Keep it on the same line: queued terminal input can be consumed by the service.
  if (service && platform === "win32") return `${command} & exit\r`;
  return `${command}\r`;
}
