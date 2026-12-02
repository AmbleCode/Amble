/**
 * A tool name as a short sentence: `send_email` → "Send email", `listIssues` → "List issues".
 * The exact name stays visible beside it wherever a decision depends on it.
 * The initialism rule includes portions:
 * Copyright (c) 2026 CopilotKit (MIT; see legal/third-party-notices.txt).
 */
export function readableToolName(name: string): string {
  const words = name
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)(?![A-Z]s(?![a-z]))([A-Z][a-z])/g, "$1 $2")
    .replace(/[._\-\s]+/g, " ")
    .trim()
    .toLowerCase();
  return words ? `${words[0]!.toUpperCase()}${words.slice(1)}` : name;
}
