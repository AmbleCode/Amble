/** Preserve command arguments; whitespace remains meaningful to the provider. */
export function composerSubmissionText(text: string): string {
  return isComposerSlashInvocation(text) ? text : text.trim();
}

export function isComposerSlashInvocation(text: string): boolean {
  return /^\s*\/[^\s/]+(?=\s|$)/.test(text);
}

/** Only known native control commands can bypass a running turn's local queue. */
export function isImmediateProviderCommand(input: {
  text: string;
  hasAttachments: boolean;
  hasExternalContent?: boolean;
  goalSupported: boolean;
  commands: readonly { name: string; kind?: string }[];
}): boolean {
  if (input.hasAttachments || input.hasExternalContent) return false;
  const name = /^\s*\/(goal|compact)(?=\s|$)/.exec(input.text)?.[1];
  if (!name) return false;
  if (name === "goal" && input.goalSupported) return true;
  return input.commands.some((command) => command.name === name && command.kind === "command");
}
