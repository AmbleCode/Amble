import { rmSync } from "node:fs";
import type { IntegrationConnectionStatus } from "@getpaseo/protocol/messages";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import {
  integrationCredentialPath,
  loadIntegrationCredentials,
  type IntegrationCredentialProviderId,
  type IntegrationProviderId,
} from "./credentials.js";
import {
  integrationTokenIssue,
  jiraCredentialIssue,
  trelloCredentialIssue,
} from "./token-validation.js";
import { invalidateIntegrationCredentialReads } from "./credential-reads.js";

const SLACK_TOKEN_PATTERN = /^xox[bp]-/u;

export type IntegrationConnectionErrorCode = "invalid_token";

export class IntegrationConnectionError extends Error {
  public readonly code: IntegrationConnectionErrorCode;
  constructor(code: IntegrationConnectionErrorCode, message: string) {
    super(message);
    this.name = "IntegrationConnectionError";
    this.code = code;
  }
}

/**
 * Wire-settable providers. Legacy clients receive the first two or four entries,
 * so new providers are appended; `acceptedProviders` selects the rest explicitly.
 */
const INTEGRATION_PROVIDERS: readonly IntegrationProviderId[] = [
  "slack",
  "microsoft-teams",
  "discord",
  "linear",
  "github",
  "notion",
  "gitlab",
  "jira",
  "asana",
  "trello",
  "airtable",
  "sentry",
  "figma",
];

const CREDENTIAL_FIELDS: Record<IntegrationCredentialProviderId, string> = {
  slack: "token",
  "microsoft-teams": "accessToken",
  discord: "token",
  linear: "apiKey",
  github: "token",
  notion: "token",
  gitlab: "token",
  jira: "token",
  asana: "token",
  trello: "token",
  airtable: "token",
  sentry: "token",
  figma: "token",
};

export function listIntegrationConnections(
  paseoHome: string,
  includeAdditionalProviders = false,
  acceptedProviders?: readonly string[],
): IntegrationConnectionStatus[] {
  const loaded = loadIntegrationCredentials(paseoHome);
  const legacyProviders = INTEGRATION_PROVIDERS.slice(0, includeAdditionalProviders ? 4 : 2);
  const providers = acceptedProviders
    ? INTEGRATION_PROVIDERS.filter((provider) => acceptedProviders.includes(provider))
    : legacyProviders;
  return providers.map((provider) => ({
    provider,
    connected:
      loaded[provider === "microsoft-teams" ? "microsoftTeams" : provider].status === "connected",
  }));
}

/** Write the owner-only credential file the integration readers load per call. */
export function saveIntegrationConnection(input: {
  paseoHome: string;
  provider: IntegrationProviderId;
  token: string;
}): IntegrationConnectionStatus {
  writeIntegrationCredential(input);
  return { provider: input.provider, connected: true };
}

export function removeIntegrationConnection(input: {
  paseoHome: string;
  provider: IntegrationProviderId;
}): IntegrationConnectionStatus {
  removeIntegrationCredential(input);
  return { provider: input.provider, connected: false };
}

/**
 * Storage primitive for any provider with a reader. Wire providers use the
 * save/remove functions above; expanded providers are written by a host owner
 * until the client can carry their IDs.
 */
export function writeIntegrationCredential(input: {
  paseoHome: string;
  provider: IntegrationCredentialProviderId;
  token: string;
}): void {
  const token = input.token.trim();
  validateToken(input.provider, token);
  const body = { [CREDENTIAL_FIELDS[input.provider]]: token };
  writePrivateFileAtomicSync(
    integrationCredentialPath(input.paseoHome, input.provider),
    `${JSON.stringify(body, null, 2)}\n`,
    { ownerOnlyAcl: true },
  );
  invalidateIntegrationCredentialReads(input.paseoHome, input.provider);
}

export function removeIntegrationCredential(input: {
  paseoHome: string;
  provider: IntegrationCredentialProviderId;
}): void {
  rmSync(integrationCredentialPath(input.paseoHome, input.provider), { force: true });
  invalidateIntegrationCredentialReads(input.paseoHome, input.provider);
}

function validateToken(provider: IntegrationCredentialProviderId, token: string): void {
  const issue = integrationTokenIssue(token);
  if (issue) throw new IntegrationConnectionError("invalid_token", issue);
  if (provider === "slack" && !SLACK_TOKEN_PATTERN.test(token)) {
    throw new IntegrationConnectionError(
      "invalid_token",
      "Slack tokens start with xoxb- (bot) or xoxp- (user).",
    );
  }
  if (provider === "jira") {
    const jiraIssue = jiraCredentialIssue(token);
    if (jiraIssue) throw new IntegrationConnectionError("invalid_token", jiraIssue);
  }
  if (provider === "trello") {
    const trelloIssue = trelloCredentialIssue(token);
    if (trelloIssue) throw new IntegrationConnectionError("invalid_token", trelloIssue);
  }
}
