/**
 * Presentation metadata for the services the host reports. The host owns the
 * catalog (which providers exist, their category and auth kind); this module
 * only names the vendor, points at existing translated copy and keeps the
 * setup guide links next to the provider they belong to.
 */

export type ConnectionCapability =
  | "mail"
  | "calendar"
  | "files"
  | "tasks"
  | "contacts"
  | "notes"
  | "sites";

export interface ConnectedApplicationMeta {
  /** Brand owner shown as "by <vendor>". Proper nouns, never translated. */
  vendor: string;
  descriptionKey: string;
  setupUrl?: string;
}

const capabilityKey = (capability: ConnectionCapability) =>
  `serviceConnections.capabilities.${capability}`;

export const CONNECTED_APPLICATION_META: Record<string, ConnectedApplicationMeta> = {
  gmail: { vendor: "Google", descriptionKey: capabilityKey("mail") },
  "google-calendar": { vendor: "Google", descriptionKey: capabilityKey("calendar") },
  "google-drive": { vendor: "Google", descriptionKey: capabilityKey("files") },
  "google-docs": { vendor: "Google", descriptionKey: capabilityKey("files") },
  "google-sheets": { vendor: "Google", descriptionKey: capabilityKey("files") },
  "google-tasks": { vendor: "Google", descriptionKey: capabilityKey("tasks") },
  "google-contacts": { vendor: "Google", descriptionKey: capabilityKey("contacts") },
  outlook: { vendor: "Microsoft", descriptionKey: capabilityKey("mail") },
  "microsoft-calendar": { vendor: "Microsoft", descriptionKey: capabilityKey("calendar") },
  onedrive: { vendor: "Microsoft", descriptionKey: capabilityKey("files") },
  onenote: { vendor: "Microsoft", descriptionKey: capabilityKey("notes") },
  sharepoint: { vendor: "Microsoft", descriptionKey: capabilityKey("sites") },
  "microsoft-todo": { vendor: "Microsoft", descriptionKey: capabilityKey("tasks") },
  "microsoft-contacts": { vendor: "Microsoft", descriptionKey: capabilityKey("contacts") },
  slack: {
    vendor: "Slack",
    descriptionKey: "settings.integrations.slack.description",
    setupUrl: "https://api.slack.com/authentication/token-types",
  },
  "microsoft-teams": {
    vendor: "Microsoft",
    descriptionKey: "settings.integrations.teams.description",
    setupUrl: "https://learn.microsoft.com/en-us/graph/permissions-reference",
  },
  discord: {
    vendor: "Discord",
    descriptionKey: "settings.integrations.discord.description",
    setupUrl: "https://docs.discord.com/developers/quick-start/getting-started",
  },
  linear: {
    vendor: "Linear",
    descriptionKey: "settings.integrations.linear.description",
    setupUrl: "https://linear.app/docs/api-and-webhooks",
  },
  github: {
    vendor: "GitHub",
    descriptionKey: "settings.integrations.github.description",
    setupUrl:
      "https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens",
  },
  notion: {
    vendor: "Notion",
    descriptionKey: "settings.integrations.notion.description",
    setupUrl: "https://developers.notion.com/guides/get-started/authorization",
  },
  gitlab: {
    vendor: "GitLab",
    descriptionKey: "serviceConnections.providers.gitlab.description",
    setupUrl: "https://docs.gitlab.com/ee/user/profile/personal_access_tokens.html",
  },
  jira: {
    vendor: "Atlassian",
    descriptionKey: "serviceConnections.providers.jira.description",
    setupUrl:
      "https://support.atlassian.com/atlassian-account/docs/manage-api-tokens-for-your-atlassian-account/",
  },
  asana: {
    vendor: "Asana",
    descriptionKey: "serviceConnections.providers.asana.description",
    setupUrl: "https://developers.asana.com/docs/personal-access-token",
  },
  trello: {
    vendor: "Atlassian",
    descriptionKey: "serviceConnections.providers.trello.description",
    setupUrl: "https://developer.atlassian.com/cloud/trello/guides/rest-api/api-introduction/",
  },
  airtable: {
    vendor: "Airtable",
    descriptionKey: "serviceConnections.providers.airtable.description",
    setupUrl: "https://airtable.com/developers/web/guides/personal-access-tokens",
  },
  sentry: {
    vendor: "Sentry",
    descriptionKey: "serviceConnections.providers.sentry.description",
    setupUrl: "https://docs.sentry.io/account/auth-tokens/",
  },
  figma: {
    vendor: "Figma",
    descriptionKey: "serviceConnections.providers.figma.description",
    setupUrl:
      "https://help.figma.com/hc/en-us/articles/8085703771159-Manage-personal-access-tokens",
  },
};

/** Copy key for a provider's one-line description, with a truthful fallback. */
export function connectedApplicationDescriptionKey(providerId: string): string {
  return CONNECTED_APPLICATION_META[providerId]?.descriptionKey ?? "serviceConnections.description";
}

export function connectedApplicationVendor(providerId: string): string | null {
  return CONNECTED_APPLICATION_META[providerId]?.vendor ?? null;
}

/**
 * OAuth services share one registration per vendor, so the guide points at the
 * vendor's client console rather than at a per-service page.
 */
const OAUTH_CLIENT_SETUP_URLS: Record<string, string> = {
  Google: "https://console.cloud.google.com/apis/credentials",
  Microsoft: "https://portal.azure.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade",
};

export function connectedApplicationSetupUrl(providerId: string): string | null {
  const meta = CONNECTED_APPLICATION_META[providerId];
  if (meta?.setupUrl) return meta.setupUrl;
  return meta ? (OAUTH_CLIENT_SETUP_URLS[meta.vendor] ?? null) : null;
}

/** Token field copy. Providers with their own wording keep it; the rest share. */
const DEFAULT_TOKEN_COPY = {
  labelKey: "settings.integrations.connection.tokenLabel",
  hintKey: "settings.integrations.connection.tokenHint",
};

const TOKEN_COPY: Record<string, { labelKey: string; hintKey: string }> = {
  slack: DEFAULT_TOKEN_COPY,
  "microsoft-teams": DEFAULT_TOKEN_COPY,
  discord: {
    labelKey: "settings.integrations.discord.tokenLabel",
    hintKey: "settings.integrations.discord.tokenHint",
  },
  linear: {
    labelKey: "settings.integrations.linear.tokenLabel",
    hintKey: "settings.integrations.linear.tokenHint",
  },
  github: {
    labelKey: "settings.integrations.github.tokenLabel",
    hintKey: "settings.integrations.github.tokenHint",
  },
  notion: {
    labelKey: "settings.integrations.notion.tokenLabel",
    hintKey: "settings.integrations.notion.tokenHint",
  },
  gitlab: {
    labelKey: "settings.integrations.connection.tokenLabel",
    hintKey: "serviceConnections.providers.gitlab.tokenHint",
  },
  jira: {
    labelKey: "serviceConnections.providers.jira.tokenLabel",
    hintKey: "serviceConnections.providers.jira.tokenHint",
  },
  asana: {
    labelKey: "settings.integrations.connection.tokenLabel",
    hintKey: "serviceConnections.providers.asana.tokenHint",
  },
  trello: {
    labelKey: "serviceConnections.providers.trello.tokenLabel",
    hintKey: "serviceConnections.providers.trello.tokenHint",
  },
  airtable: {
    labelKey: "settings.integrations.connection.tokenLabel",
    hintKey: "serviceConnections.providers.airtable.tokenHint",
  },
  sentry: {
    labelKey: "settings.integrations.connection.tokenLabel",
    hintKey: "serviceConnections.providers.sentry.tokenHint",
  },
  figma: {
    labelKey: "settings.integrations.connection.tokenLabel",
    hintKey: "serviceConnections.providers.figma.tokenHint",
  },
};

export function connectedApplicationTokenCopy(providerId: string): {
  labelKey: string;
  hintKey: string;
} {
  return TOKEN_COPY[providerId] ?? DEFAULT_TOKEN_COPY;
}

/** Vendor words people type that are not part of every display name. */
const SEARCH_ALIASES: Record<string, string> = {
  gmail: "google mail",
  "google-calendar": "google",
  "google-drive": "google",
  "google-docs": "google documents",
  "google-sheets": "google spreadsheets",
  "google-tasks": "google",
  "google-contacts": "google",
  outlook: "microsoft outlook mail",
  "microsoft-calendar": "microsoft outlook",
  onedrive: "microsoft",
  onenote: "microsoft",
  sharepoint: "microsoft",
  "microsoft-todo": "microsoft to do",
  "microsoft-contacts": "microsoft outlook",
  "microsoft-teams": "microsoft teams",
  gitlab: "gitlab git",
  jira: "jira atlassian",
  trello: "trello atlassian",
  sentry: "sentry error monitoring",
  figma: "figma design",
};

export function connectedApplicationSearchText(providerId: string): string {
  return [SEARCH_ALIASES[providerId] ?? "", connectedApplicationVendor(providerId) ?? ""]
    .join(" ")
    .trim()
    .toLocaleLowerCase();
}
