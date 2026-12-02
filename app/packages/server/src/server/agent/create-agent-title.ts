// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { MAX_EXPLICIT_AGENT_TITLE_CHARS } from "@getpaseo/protocol/agent-title-limits";
import type { FirstAgentContext } from "@getpaseo/protocol/messages";

function deriveInitialAgentTitle(prompt: string): string | null {
  const firstContentLine = prompt
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!firstContentLine) {
    return null;
  }
  const normalized = firstContentLine.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }
  if (normalized.length <= MAX_EXPLICIT_AGENT_TITLE_CHARS) {
    return normalized;
  }
  // Keep enough context for wide lists; each surface owns its visual truncation.
  const prefix = normalized.slice(0, MAX_EXPLICIT_AGENT_TITLE_CHARS - 1);
  const wordBoundary = normalized.lastIndexOf(" ", MAX_EXPLICIT_AGENT_TITLE_CHARS - 1);
  // Unbroken text still needs a bound, without leaving half of a surrogate pair.
  const clamped =
    wordBoundary > 0 ? prefix.slice(0, wordBoundary) : prefix.replace(/[\uD800-\uDBFF]$/u, "");
  return `${clamped}…`;
}

export function resolveCreateAgentTitles(options: {
  configTitle?: string | null;
  initialPrompt?: string | null;
}): { explicitTitle: string | null; provisionalTitle: string | null } {
  const explicitTitle =
    typeof options.configTitle === "string" && options.configTitle.trim().length > 0
      ? options.configTitle.trim()
      : null;
  const trimmedPrompt = options.initialPrompt?.trim();
  const provisionalTitle =
    explicitTitle ?? (trimmedPrompt ? deriveInitialAgentTitle(trimmedPrompt) : null);

  return {
    explicitTitle,
    provisionalTitle,
  };
}

export function resolveFirstAgentPromptTitle(firstAgentContext?: FirstAgentContext): string | null {
  return (
    resolveCreateAgentTitles({
      initialPrompt: firstAgentContext?.prompt,
    }).provisionalTitle ?? null
  );
}
