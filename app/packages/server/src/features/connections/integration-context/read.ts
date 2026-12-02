import type {
  IntegrationContextReadResult,
  IntegrationConnectionProvider,
} from "@getpaseo/protocol/messages";
import type { IntegrationContextService, IntegrationContextErrorCode } from "./service.js";

const messages: Record<IntegrationContextErrorCode, string> = {
  unsupported_link:
    "Use a supported message, issue, task, card, record, error or design link from a connected service: Slack, Teams, Discord, Linear, GitHub, GitLab, Jira, Asana, Trello, Airtable, Sentry, Notion or Figma.",
  not_connected:
    "Save a credential for this source in Settings → Integrations on this computer, then read the link again.",
  invalid_credentials:
    "Replace the saved credential in Settings → Integrations, then read the link again.",
  unauthorized:
    "The source rejected the credential. Check its access and replace it in Settings → Integrations.",
  forbidden: "This credential cannot read the linked content. Check access in the source app.",
  not_in_channel: "Invite the connected Slack app to this channel, then read the link again.",
  not_found:
    "The linked content could not be found. Check the original link and access in the source app.",
  rate_limited: "The source is limiting requests. Wait before reading this link again.",
  unreachable: "The source could not be reached. Check the computer's connection and try again.",
  invalid_response: "The source returned content Amble could not read. Try again later.",
};

/**
 * `integration-context` replies use the closed provider enum older plugins
 * compile. GitLab, Jira, Asana, Trello, Airtable, Sentry and Figma reads are
 * agent-tool only until that enum and its client surfaces accept their IDs.
 */
const WIRE_CONTEXT_PROVIDERS = [
  "slack",
  "microsoft-teams",
  "discord",
  "linear",
  "github",
  "notion",
] as const satisfies readonly IntegrationConnectionProvider[];

function isWireContextProvider(
  provider: string,
): provider is (typeof WIRE_CONTEXT_PROVIDERS)[number] {
  return (WIRE_CONTEXT_PROVIDERS as readonly string[]).includes(provider);
}

/** Renderer-facing projection: credentials, paths and raw provider errors stay with their owner. */
export async function readIntegrationContext(
  service: IntegrationContextService | undefined,
  url: string,
  signal: AbortSignal,
): Promise<IntegrationContextReadResult> {
  if (!service)
    return {
      status: "unavailable",
      code: "unreachable",
      message: "Update this computer to read context without an agent.",
    };
  try {
    const result = await service.resolve(url, { signal });
    if (result.status === "unavailable")
      return { status: "unavailable", code: result.code, message: messages[result.code] };
    const { provider } = result.document;
    if (!isWireContextProvider(provider))
      return {
        status: "unavailable",
        code: "unsupported_link",
        message:
          "This surface reads Slack, Teams, Discord, Linear, GitHub and Notion context. Ask the agent to read this link, or open it in its source app.",
      };
    // Older Slack/Teams readers budget message bodies before adding author/time headers.
    // Keep the exact prefix, without changing the agent tool's existing output.
    const markdown = result.document.markdown.slice(0, 40_000);
    return {
      status: "resolved",
      document: {
        ...result.document,
        provider,
        markdown,
        truncated: result.document.truncated || markdown.length < result.document.markdown.length,
        readAt: new Date().toISOString(),
      },
    };
  } catch {
    return { status: "unavailable", code: "unreachable", message: messages.unreachable };
  }
}
