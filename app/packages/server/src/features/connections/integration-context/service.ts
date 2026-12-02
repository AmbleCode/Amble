import {
  SlackContextError,
  fetchSlackThreadContext,
  formatSlackThreadContext,
  parseSlackMessageLink,
  type SlackMessageLink,
} from "../../../integrations/slack/index.js";
import {
  TeamsContextError,
  fetchTeamsThreadContext,
  formatTeamsThreadContext,
  parseTeamsMessageLink,
  type TeamsMessageLink,
} from "../../../integrations/microsoft-teams/index.js";
import { loadIntegrationCredentials, type IntegrationCredentialProviderId } from "./credentials.js";
import { ContextReadError } from "../../../integrations/context-reader/index.js";
import { matchContextReader } from "./readers.js";
import {
  IntegrationCredentialChangedError,
  withIntegrationCredentialRead,
} from "./credential-reads.js";

export type IntegrationContextErrorCode =
  | "unsupported_link"
  | "not_connected"
  | "invalid_credentials"
  | "unauthorized"
  | "forbidden"
  | "not_in_channel"
  | "not_found"
  | "rate_limited"
  | "unreachable"
  | "invalid_response";

export interface IntegrationContextDocument {
  provider: IntegrationCredentialProviderId;
  url: string;
  title: string;
  markdown: string;
  messageCount: number;
  truncated: boolean;
}

export type IntegrationContextResult =
  | { status: "resolved"; document: IntegrationContextDocument }
  | {
      status: "unavailable";
      code: IntegrationContextErrorCode;
      message: string;
      provider?: IntegrationCredentialProviderId;
    };

export interface IntegrationContextRuntimeOptions {
  signal?: AbortSignal;
}

export interface IntegrationContextService {
  resolve(
    url: string,
    options?: IntegrationContextRuntimeOptions,
  ): Promise<IntegrationContextResult>;
}

export interface CreateIntegrationContextServiceOptions {
  paseoHome: string;
  fetchImpl?: typeof fetch;
}

/**
 * Read the conversation behind a supported message or issue link.
 *
 * Credentials are read per call from owner-only files under the host's Amble
 * home, so a connection works as soon as its file exists. Providers are
 * resolved by link shape; unsupported links are refused instead of guessed.
 */
export function createIntegrationContextService(
  options: CreateIntegrationContextServiceOptions,
): IntegrationContextService {
  const injectedFetch = options.fetchImpl;

  async function readWithConnection(
    provider: IntegrationCredentialProviderId,
    runtime: IntegrationContextRuntimeOptions | undefined,
    read: (fetchImpl: typeof fetch, signal: AbortSignal) => Promise<IntegrationContextResult>,
  ): Promise<IntegrationContextResult> {
    try {
      return await withIntegrationCredentialRead(
        options.paseoHome,
        provider,
        runtime?.signal,
        (signal, assertCurrent) =>
          read(async (url, init) => {
            assertCurrent();
            return (injectedFetch ?? fetch)(url, init);
          }, signal),
      );
    } catch (error) {
      runtime?.signal?.throwIfAborted();
      if (error instanceof IntegrationCredentialChangedError)
        return unavailable("not_connected", error.message, provider);
      throw error;
    }
  }

  async function resolveSlack(
    url: string,
    link: SlackMessageLink,
    runtime: IntegrationContextRuntimeOptions | undefined,
    fetchImpl: typeof fetch,
  ): Promise<IntegrationContextResult> {
    const loaded = loadIntegrationCredentials(options.paseoHome).slack;
    if (loaded.status === "missing") {
      return unavailable(
        "not_connected",
        `Slack is not connected on this host. Save a Slack bot or user token in ${loaded.path} as {"token": "xoxb-…"} and try again.`,
        "slack",
      );
    }
    if (loaded.status === "invalid") {
      return unavailable(
        "invalid_credentials",
        `The Slack credential file ${loaded.path} is not valid. It must be JSON with a non-empty "token" field.`,
        "slack",
      );
    }

    try {
      const context = await fetchSlackThreadContext({
        token: loaded.credentials.token,
        link,
        fetchImpl,
        ...(runtime?.signal ? { signal: runtime.signal } : {}),
      });
      return {
        status: "resolved",
        document: {
          provider: "slack",
          url,
          title: `Slack thread in channel ${context.channelId}`,
          markdown: formatSlackThreadContext(context),
          messageCount: context.messages.length,
          truncated: context.truncated,
        },
      };
    } catch (error) {
      if (error instanceof SlackContextError) {
        return unavailable(error.code, error.message, "slack");
      }
      throw error;
    }
  }

  async function resolveTeams(
    url: string,
    link: TeamsMessageLink,
    runtime: IntegrationContextRuntimeOptions | undefined,
    fetchImpl: typeof fetch,
  ): Promise<IntegrationContextResult> {
    const loaded = loadIntegrationCredentials(options.paseoHome).microsoftTeams;
    if (loaded.status === "missing") {
      return unavailable(
        "not_connected",
        `Microsoft Teams is not connected on this host. Save a Microsoft Graph access token in ${loaded.path} as {"accessToken": "…"} and try again.`,
        "microsoft-teams",
      );
    }
    if (loaded.status === "invalid") {
      return unavailable(
        "invalid_credentials",
        `The Microsoft Teams credential file ${loaded.path} is not valid. It must be JSON with a non-empty "accessToken" field.`,
        "microsoft-teams",
      );
    }

    try {
      const context = await fetchTeamsThreadContext({
        accessToken: loaded.credentials.accessToken,
        link,
        fetchImpl,
        ...(runtime?.signal ? { signal: runtime.signal } : {}),
      });
      return {
        status: "resolved",
        document: {
          provider: "microsoft-teams",
          url,
          title:
            context.conversationKind === "channel"
              ? "Microsoft Teams channel thread"
              : "Microsoft Teams chat excerpt",
          markdown: formatTeamsThreadContext(context),
          messageCount: context.messages.length,
          truncated: context.truncated,
        },
      };
    } catch (error) {
      if (error instanceof TeamsContextError) {
        return unavailable(error.code, error.message, "microsoft-teams");
      }
      throw error;
    }
  }

  return {
    async resolve(url, runtime) {
      const trimmed = url.trim();
      if (!trimmed) {
        return unavailable(
          "unsupported_link",
          "Provide a link from a service this computer supports. Use a Slack, Teams, Discord, Linear, GitHub, GitLab, Jira, Asana, Trello, Airtable, Sentry, Notion or Figma link.",
        );
      }

      const slackLink = parseSlackMessageLink(trimmed);
      if (slackLink) {
        return readWithConnection("slack", runtime, (fetchImpl, signal) =>
          resolveSlack(trimmed, slackLink, { signal }, fetchImpl),
        );
      }
      const teamsLink = parseTeamsMessageLink(trimmed);
      if (teamsLink) {
        return readWithConnection("microsoft-teams", runtime, (fetchImpl, signal) =>
          resolveTeams(trimmed, teamsLink, { signal }, fetchImpl),
        );
      }
      const reader = matchContextReader(trimmed, injectedFetch);
      if (reader) {
        return readWithConnection(reader.provider, runtime, async (fetchImpl, signal) => {
          const activeReader = matchContextReader(trimmed, fetchImpl)!;
          const loaded = loadIntegrationCredentials(options.paseoHome)[activeReader.provider];
          if (loaded.status !== "connected") {
            return unavailable(
              loaded.status === "missing" ? "not_connected" : "invalid_credentials",
              `${activeReader.label} has no valid saved credential on this host. Save ${activeReader.credentialDescription} on the computer running the agent (host file: ${loaded.path}).`,
              activeReader.provider,
            );
          }
          try {
            const credential =
              "apiKey" in loaded.credentials ? loaded.credentials.apiKey : loaded.credentials.token;
            const context = await activeReader.read(credential, signal);
            return {
              status: "resolved",
              document: { provider: activeReader.provider, url: trimmed, ...context },
            };
          } catch (error) {
            if (error instanceof ContextReadError)
              return unavailable(error.code, error.message, activeReader.provider);
            throw error;
          }
        });
      }

      return unavailable(
        "unsupported_link",
        "Use a link from a service this computer supports: Slack or Teams messages, Discord messages, Linear/GitHub/GitLab/Jira/Asana/Trello/Airtable/Sentry issues or records, Notion pages, or Figma files.",
      );
    },
  };
}

function unavailable(
  code: IntegrationContextErrorCode,
  message: string,
  provider?: IntegrationCredentialProviderId,
): IntegrationContextResult {
  return { status: "unavailable", code, message, ...(provider ? { provider } : {}) };
}
