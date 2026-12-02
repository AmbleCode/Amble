import { getForgeDefinitionOrNeutral } from "@getpaseo/protocol/forge-manifest";
import type { AgentIntakeSeed, AgentIntakeSource, AgentIntakeSummary } from "./types";

/** Hard bound on any forge body or message copied into a seed prompt. */
export const AGENT_INTAKE_SUMMARY_MAX_CHARS = 1200;
/** Hard bound on a generated seed title. */
export const AGENT_INTAKE_TITLE_MAX_CHARS = 120;

/**
 * Collapse a source's text into one bounded block: strip control characters and
 * repeated whitespace, trim, then truncate. A null/blank body stays null so the
 * seed can say the forge returned nothing instead of inventing a summary.
 */
export function boundAgentIntakeText(
  value: string | null | undefined,
  maxChars: number = AGENT_INTAKE_SUMMARY_MAX_CHARS,
): string | null {
  if (!value) {
    return null;
  }
  const collapsed = value
    // Strip every Unicode control character (\p{Cc}), not a hand-listed range.
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim();
  if (!collapsed) {
    return null;
  }
  if (collapsed.length <= maxChars) {
    return collapsed;
  }
  return `${collapsed.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/**
 * Build the bounded task seed for an intake source. The reference is the
 * source of truth; the summary only orients the agent. No credentials, file
 * contents or absolute paths are ever included.
 */
export function buildAgentIntakeSeed(
  source: AgentIntakeSource,
  summary: AgentIntakeSummary | null,
): AgentIntakeSeed {
  if (source.kind === "forge") {
    return buildForgeSeed(source, summary);
  }
  return buildMessageSeed(source);
}

function buildForgeSeed(
  source: Extract<AgentIntakeSource, { kind: "forge" }>,
  summary: AgentIntakeSummary | null,
): AgentIntakeSeed {
  const reference = source.reference;
  const definition = getForgeDefinitionOrNeutral(reference.forge);
  const noun = reference.kind === "change_request" ? definition.changeRequestNoun : "issue";
  const numberPrefix =
    reference.kind === "change_request"
      ? definition.changeRequestNumberPrefix
      : definition.issueNumberPrefix;
  const numberLabel = `${numberPrefix}${reference.number}`;
  const title = boundAgentIntakeText(
    summary?.title
      ? `${numberLabel} ${summary.title}`
      : `${definition.displayName} ${noun} ${numberLabel}`,
    AGENT_INTAKE_TITLE_MAX_CHARS,
  );
  const body = summary?.body ? boundAgentIntakeText(summary.body) : null;
  const linkedMessage =
    source.text && source.text !== reference.url ? boundAgentIntakeText(source.text) : null;

  const lines = [
    `You are picking up a linked ${definition.displayName} ${noun}.`,
    "",
    `Reference: ${reference.url}`,
    `Repository: ${reference.host}/${reference.projectPath}`,
    `${numberLabel}${summary?.title ? `: ${summary.title}` : ""}`,
    ...(summary?.state ? [`State: ${summary.state}`] : []),
    ...(summary && summary.labels.length > 0 ? [`Labels: ${summary.labels.join(", ")}`] : []),
  ];
  if (linkedMessage) {
    lines.push("", "Linked from a message:", linkedMessage);
  }
  lines.push(
    "",
    body
      ? `Summary:\n${body}`
      : "Summary: the forge returned no body; read the reference for details.",
    "",
    "Gather the context you need from the repository before changing anything, and stay within the linked scope.",
  );

  return {
    title: title ?? `${definition.displayName} ${noun} ${numberLabel}`,
    prompt: lines.join("\n"),
    reference,
  };
}

function buildMessageSeed(
  source: Extract<AgentIntakeSource, { kind: "message" }>,
): AgentIntakeSeed {
  const body = boundAgentIntakeText(source.text) ?? source.text;
  const title = boundAgentIntakeText(source.text, AGENT_INTAKE_TITLE_MAX_CHARS) ?? "Shared task";
  const opener = source.label
    ? `You are picking up a task shared by ${source.label}.`
    : "You are picking up a task shared with you.";
  const prompt = [
    opener,
    "",
    "Message:",
    body,
    "",
    "Gather the context you need from the repository before changing anything.",
  ].join("\n");
  return { title, prompt, reference: null };
}
