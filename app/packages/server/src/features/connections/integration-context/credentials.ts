import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { IntegrationConnectionProvider } from "@getpaseo/protocol/messages";
import { ensurePrivateFile } from "../../../server/private-files.js";
import {
  integrationTokenIssue,
  jiraCredentialIssue,
  trelloCredentialIssue,
} from "./token-validation.js";

export type IntegrationProviderId = IntegrationConnectionProvider;

/**
 * Providers with a link reader. The expanded token providers now have a wire
 * provider ID and a client form, but `integrations.context.read.response`
 * still projects only the legacy six-provider document enum.
 */
export type LinkedContextProviderId =
  | "discord"
  | "linear"
  | "github"
  | "gitlab"
  | "jira"
  | "asana"
  | "trello"
  | "airtable"
  | "sentry"
  | "figma"
  | "notion";

export type IntegrationCredentialProviderId =
  | IntegrationProviderId
  | Exclude<LinkedContextProviderId, IntegrationProviderId>;

const TokenSchema = z
  .string()
  .trim()
  .refine((token) => integrationTokenIssue(token) === undefined);
const SlackCredentialsSchema = z.object({ token: TokenSchema }).strict();
const TeamsCredentialsSchema = z.object({ accessToken: TokenSchema }).strict();
const LinearCredentialsSchema = z.object({ apiKey: TokenSchema }).strict();
const JiraCredentialsSchema = z
  .object({ token: TokenSchema.refine((token) => jiraCredentialIssue(token) === undefined) })
  .strict();
const TrelloCredentialsSchema = z
  .object({ token: TokenSchema.refine((token) => trelloCredentialIssue(token) === undefined) })
  .strict();

export interface SlackCredentials {
  token: string;
}

export interface TeamsCredentials {
  accessToken: string;
}

export interface IntegrationCredentials {
  slack: CredentialLoadResult<SlackCredentials>;
  microsoftTeams: CredentialLoadResult<TeamsCredentials>;
  discord: CredentialLoadResult<SlackCredentials>;
  linear: CredentialLoadResult<{ apiKey: string }>;
  github: CredentialLoadResult<SlackCredentials>;
  notion: CredentialLoadResult<SlackCredentials>;
  gitlab: CredentialLoadResult<SlackCredentials>;
  jira: CredentialLoadResult<SlackCredentials>;
  asana: CredentialLoadResult<SlackCredentials>;
  trello: CredentialLoadResult<SlackCredentials>;
  airtable: CredentialLoadResult<SlackCredentials>;
  sentry: CredentialLoadResult<SlackCredentials>;
  figma: CredentialLoadResult<SlackCredentials>;
}

export type CredentialLoadResult<T> =
  | { status: "connected"; credentials: T }
  | { status: "missing"; path: string }
  | { status: "invalid"; path: string };

const CREDENTIAL_FILES: Record<IntegrationCredentialProviderId, string> = {
  slack: "slack.json",
  "microsoft-teams": "microsoft-teams.json",
  discord: "discord.json",
  linear: "linear.json",
  github: "github.json",
  notion: "notion.json",
  gitlab: "gitlab.json",
  jira: "jira.json",
  asana: "asana.json",
  trello: "trello.json",
  airtable: "airtable.json",
  sentry: "sentry.json",
  figma: "figma.json",
};

/** Every service whose shared links `integrations_get_context` can read. */
export const LINKED_CONTEXT_PROVIDER_IDS: readonly string[] = Object.keys(CREDENTIAL_FILES);

/**
 * Owner-only credential file written by Settings or a headless host owner.
 */
export function integrationCredentialPath(
  paseoHome: string,
  provider: IntegrationCredentialProviderId,
): string {
  return path.join(paseoHome, "integrations", CREDENTIAL_FILES[provider]);
}

/** One single-token provider's file, for callers that need no other. */
export function loadIntegrationCredential(
  paseoHome: string,
  provider: "github",
): CredentialLoadResult<SlackCredentials> {
  return readCredentialFile(paseoHome, provider, SlackCredentialsSchema);
}

export function loadIntegrationCredentials(paseoHome: string): IntegrationCredentials {
  return {
    slack: readCredentialFile(paseoHome, "slack", SlackCredentialsSchema),
    microsoftTeams: readCredentialFile(paseoHome, "microsoft-teams", TeamsCredentialsSchema),
    discord: readCredentialFile(paseoHome, "discord", SlackCredentialsSchema),
    linear: readCredentialFile(paseoHome, "linear", LinearCredentialsSchema),
    github: readCredentialFile(paseoHome, "github", SlackCredentialsSchema),
    notion: readCredentialFile(paseoHome, "notion", SlackCredentialsSchema),
    gitlab: readCredentialFile(paseoHome, "gitlab", SlackCredentialsSchema),
    jira: readCredentialFile(paseoHome, "jira", JiraCredentialsSchema),
    asana: readCredentialFile(paseoHome, "asana", SlackCredentialsSchema),
    trello: readCredentialFile(paseoHome, "trello", TrelloCredentialsSchema),
    airtable: readCredentialFile(paseoHome, "airtable", SlackCredentialsSchema),
    sentry: readCredentialFile(paseoHome, "sentry", SlackCredentialsSchema),
    figma: readCredentialFile(paseoHome, "figma", SlackCredentialsSchema),
  };
}

function readCredentialFile<T>(
  paseoHome: string,
  provider: IntegrationCredentialProviderId,
  schema: z.ZodType<T>,
): CredentialLoadResult<T> {
  const filePath = integrationCredentialPath(paseoHome, provider);
  if (!existsSync(filePath)) {
    return { status: "missing", path: filePath };
  }

  ensurePrivateFile(filePath);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(filePath, "utf8"));
  } catch {
    return { status: "invalid", path: filePath };
  }

  const result = schema.safeParse(parsed);
  return result.success
    ? { status: "connected", credentials: result.data }
    : { status: "invalid", path: filePath };
}
