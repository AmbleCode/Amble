/**
 * Host-owned connector catalogue (ADR-0161, owner decision 2026-11-25).
 *
 * Every entry names a vendor-hosted remote MCP server whose address and auth styles are stated
 * in the vendor's own documentation, linked in `docsUrl` and quoted in `source`. An app with no
 * verifiable endpoint is listed in `CONNECTORS_NOT_INCLUDED` with the reason instead of being
 * guessed. The catalogue is static data: no credential, no header value, no permission default
 * and no enabled state. See docs/research/connector-catalogue-composio-20261125.md.
 *
 * Which entries the app list shows is decided in `catalog-hidden.ts`, from the evidence in
 * docs/research/connector-evidence-20261129.md.
 */
import type { ConnectorAccess, ConnectorDefinition } from "@getpaseo/protocol/connectors";
import { HIDDEN_CONNECTORS } from "./catalog-hidden.js";
import { VENDOR_CONNECTORS } from "./catalog-vendor.js";

const GITHUB_DOCS =
  "https://docs.github.com/en/copilot/how-tos/copilot-in-your-ide/customize-copilot/extend-copilot-with-tools-and-context/set-up-the-github-mcp-server";
const LINEAR_DOCS = "https://linear.app/docs/mcp";
const NOTION_DOCS = "https://developers.notion.com/guides/mcp/get-started-with-mcp";
const SLACK_DOCS = "https://docs.slack.dev/ai/slack-mcp-server";
const GOOGLE_DRIVE_DOCS =
  "https://developers.google.com/workspace/drive/api/guides/configure-mcp-server";
const GOOGLE_CALENDAR_DOCS =
  "https://developers.google.com/workspace/calendar/api/guides/configure-mcp-server";
const GMAIL_DOCS = "https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server";
const JIRA_DOCS =
  "https://support.atlassian.com/atlassian-ai-gateway/docs/get-started-with-the-atlassian-remote-mcp-server/";
const FIGMA_DOCS = "https://developers.figma.com/docs/figma-mcp-server/";
const STRIPE_DOCS = "https://docs.stripe.com/mcp";

const CORE_CONNECTORS: readonly ConnectorDefinition[] = [
  {
    id: "github",
    name: "GitHub",
    category: "Code",
    description: "Repositories, issues, pull requests and code search.",
    docsUrl: GITHUB_DOCS,
    source:
      "Vendor docs read 2026-11-25: remote server https://api.githubcopilot.com/mcp/; OAuth by default or a personal access token as `Authorization: Bearer`. Unauthenticated check 2026-11-28: GitHub's authorization server offers no client registration.",
    monogram: "GH",
    availability: "general",
    authKinds: ["oauth2", "api-key"],
    requiresOwnOAuthClient: true,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://api.githubcopilot.com/mcp/" },
    apiKey: {
      header: "authorization-bearer",
      hintUrl: "https://github.com/settings/tokens",
      testUrl: "https://api.github.com/user",
    },
    kindHints: ["read", "write", "delete"],
  },
  {
    id: "linear",
    name: "Linear",
    category: "Work",
    description: "Issues, projects, documents and comments.",
    docsUrl: LINEAR_DOCS,
    source:
      "Vendor docs read 2026-11-25: https://mcp.linear.app/mcp uses Streamable HTTP with OAuth 2.1 dynamic registration, or a bearer token / Linear API key. /mcp/readonly exposes read tools only.",
    monogram: "LI",
    availability: "general",
    authKinds: ["oauth2", "api-key"],
    requiresOwnOAuthClient: false,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://mcp.linear.app/mcp" },
    apiKey: {
      header: "authorization-bearer",
      hintUrl: "https://linear.app/settings/api",
      testUrl: null,
    },
    kindHints: ["read", "write", "delete"],
  },
  {
    id: "notion",
    name: "Notion",
    category: "Work",
    description: "Workspace pages, databases, comments and search.",
    docsUrl: NOTION_DOCS,
    source:
      "Vendor docs read 2026-11-25: remote server https://mcp.notion.com/mcp with OAuth; Business and Enterprise owners may create an MCP token sent as a bearer token.",
    monogram: "NO",
    availability: "general",
    authKinds: ["oauth2", "bearer-token"],
    requiresOwnOAuthClient: false,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://mcp.notion.com/mcp" },
    apiKey: {
      header: "authorization-bearer",
      hintUrl: "https://www.notion.so/my-integrations",
      testUrl: null,
    },
    kindHints: ["read", "write", "delete"],
  },
  {
    id: "slack",
    name: "Slack",
    category: "Communication",
    description: "Search, read and send messages, canvases, files and lists.",
    docsUrl: SLACK_DOCS,
    source:
      "Vendor docs read 2026-11-25: https://mcp.slack.com/mcp, Streamable HTTP, confidential OAuth using the client's own Slack app client_id/secret; no dynamic client registration. Only listed or internal Slack apps may use it.",
    monogram: "SL",
    availability: "requires-app-registration",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: true,
    scopes: [
      "search:read.public",
      "search:read.private",
      "search:read.mpim",
      "search:read.im",
      "search:read.files",
      "search:read.users",
      "files:read",
      "channels:history",
      "groups:history",
      "im:history",
      "mpim:history",
      "channels:read",
      "groups:read",
      "users:read",
      "chat:write",
      "reactions:read",
      "reactions:write",
      "canvases:read",
      "canvases:write",
      "lists:read",
      "lists:write",
    ],
    endpoint: { kind: "mcp", transport: "http", url: "https://mcp.slack.com/mcp" },
    apiKey: null,
    kindHints: ["read", "write", "send", "share"],
  },
  {
    id: "google-drive",
    name: "Google Drive",
    category: "Files",
    description: "Search, read, create and share Drive files.",
    docsUrl: GOOGLE_DRIVE_DOCS,
    source:
      "Vendor docs read 2026-11-25: https://drivemcp.googleapis.com/mcp/v1, Streamable HTTP with OAuth and the client's own Google Cloud OAuth client; Google Workspace Developer Preview enrollment required.",
    monogram: "GD",
    availability: "preview",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: true,
    scopes: [
      "https://www.googleapis.com/auth/drive.readonly",
      "https://www.googleapis.com/auth/drive.file",
    ],
    endpoint: {
      kind: "mcp",
      transport: "http",
      url: "https://drivemcp.googleapis.com/mcp/v1",
    },
    apiKey: null,
    kindHints: ["read", "write", "delete", "share"],
  },
  {
    id: "google-calendar",
    name: "Google Calendar",
    category: "Work",
    description: "List calendars and events, check availability, create or change events.",
    docsUrl: GOOGLE_CALENDAR_DOCS,
    source:
      "Vendor docs read 2026-11-25: https://calendarmcp.googleapis.com/mcp/v1, Streamable HTTP with OAuth and the client's own Google Cloud OAuth client; Google Workspace Developer Preview enrollment required.",
    monogram: "GC",
    availability: "preview",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: true,
    scopes: [
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      "https://www.googleapis.com/auth/calendar.events.freebusy",
      "https://www.googleapis.com/auth/calendar.events.readonly",
      "https://www.googleapis.com/auth/calendar.events",
    ],
    endpoint: {
      kind: "mcp",
      transport: "http",
      url: "https://calendarmcp.googleapis.com/mcp/v1",
    },
    apiKey: null,
    kindHints: ["read", "write", "delete", "send"],
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "Communication",
    description: "Search and read mail, create drafts and change labels.",
    docsUrl: GMAIL_DOCS,
    source:
      "Vendor docs read 2026-11-25: https://gmailmcp.googleapis.com/mcp/v1, Streamable HTTP with OAuth and the client's own Google Cloud OAuth client; Google Workspace Developer Preview enrollment required.",
    monogram: "GM",
    availability: "preview",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: true,
    scopes: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/gmail.compose",
      "https://www.googleapis.com/auth/gmail.modify",
    ],
    endpoint: {
      kind: "mcp",
      transport: "http",
      url: "https://gmailmcp.googleapis.com/mcp/v1",
    },
    apiKey: null,
    kindHints: ["read", "write", "send", "delete"],
  },
  {
    id: "jira",
    name: "Atlassian (Jira & Confluence)",
    category: "Work",
    description: "Jira issues and projects, Confluence pages and search.",
    docsUrl: JIRA_DOCS,
    source:
      "Vendor page read 2026-11-25: Atlassian Remote MCP Server at https://mcp.atlassian.com/v2/mcp with OAuth; install guide links from atlassian.com/platform/remote-mcp-server.",
    monogram: "AT",
    availability: "general",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: false,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://mcp.atlassian.com/v2/mcp" },
    apiKey: null,
    kindHints: ["read", "write", "delete"],
  },
  {
    id: "figma",
    name: "Figma",
    category: "Design",
    description: "Read design context, components and variables from Figma files.",
    docsUrl: FIGMA_DOCS,
    source:
      "Vendor docs read 2026-11-25: remote server at https://mcp.figma.com/mcp over HTTP; the developer guide lists it as the recommended setup without the desktop app.",
    monogram: "FI",
    availability: "general",
    authKinds: ["oauth2"],
    requiresOwnOAuthClient: false,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://mcp.figma.com/mcp" },
    apiKey: null,
    kindHints: ["read"],
  },
  {
    id: "stripe",
    name: "Stripe",
    category: "Finance",
    description: "Read and change Stripe objects, including payment actions.",
    docsUrl: STRIPE_DOCS,
    source:
      "Vendor docs read 2026-11-25: https://mcp.stripe.com over HTTP; OAuth for user sessions or an agent API key as `Authorization: Bearer`. Money-moving tools require separate human confirmation.",
    monogram: "ST",
    availability: "general",
    authKinds: ["oauth2", "api-key"],
    requiresOwnOAuthClient: false,
    scopes: [],
    endpoint: { kind: "mcp", transport: "http", url: "https://mcp.stripe.com" },
    apiKey: {
      header: "authorization-bearer",
      hintUrl: "https://dashboard.stripe.com/apikeys",
      testUrl: "https://api.stripe.com/v1/account",
    },
    kindHints: ["read", "write", "pay"],
  },
];

export const CONNECTORS: readonly ConnectorDefinition[] = [
  ...CORE_CONNECTORS,
  ...VENDOR_CONNECTORS,
];

/** Apps considered and left out. Reasons are for maintainers, not for display. */
export const CONNECTORS_NOT_INCLUDED: readonly { id: string; reason: string }[] = [
  {
    id: "deepwiki",
    reason:
      "Address appears only in an upstream test fixture; no vendor documentation page was found.",
  },
];

/** Every definition, hidden ones included, so a saved connection can always be resolved. */
export function findConnector(id: string): ConnectorDefinition | null {
  return CONNECTORS.find((entry) => entry.id === id) ?? null;
}

/** False for an entry left off the app list for the time being (`catalog-hidden.ts`). */
export function isConnectorListed(id: string): boolean {
  return !Object.hasOwn(HIDDEN_CONNECTORS, id);
}

export interface ConnectorReadOnlyVariant {
  /** The vendor's documented read-only MCP address, when it has one. */
  url?: string;
  /** The vendor's read-only scopes, when its endpoint narrows by OAuth scope. */
  scopes?: readonly string[];
}

/**
 * Read-only ways a vendor documents for its own server (checked 2026-12-19). An app without a
 * variant here offers read-write only; client-side filtering cannot make its server read-only.
 */
const READ_ONLY_VARIANTS: Readonly<Record<string, ConnectorReadOnlyVariant>> = {
  github: { url: "https://api.githubcopilot.com/mcp/readonly" },
  linear: { url: "https://mcp.linear.app/mcp/readonly" },
  gmail: { scopes: ["https://www.googleapis.com/auth/gmail.readonly"] },
  "google-calendar": {
    scopes: [
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      "https://www.googleapis.com/auth/calendar.events.freebusy",
      "https://www.googleapis.com/auth/calendar.events.readonly",
    ],
  },
  "google-drive": { scopes: ["https://www.googleapis.com/auth/drive.readonly"] },
  slack: {
    scopes: [
      "search:read.public",
      "search:read.private",
      "search:read.mpim",
      "search:read.im",
      "search:read.files",
      "search:read.users",
      "files:read",
      "channels:history",
      "groups:history",
      "im:history",
      "mpim:history",
      "channels:read",
      "groups:read",
      "users:read",
      "reactions:read",
      "canvases:read",
      "lists:read",
    ],
  },
};

/** The documented read-only variant, or null when the app has none. */
export function connectorReadOnlyVariant(
  definition: ConnectorDefinition,
): ConnectorReadOnlyVariant | null {
  const variant = READ_ONLY_VARIANTS[definition.id];
  if (!variant) return null;
  if (variant.url !== undefined) {
    if (definition.endpoint.kind !== "mcp" || !isSafeConnectorUrl(variant.url)) return null;
  }
  if (variant.scopes !== undefined) {
    if (!variant.scopes.every((scope) => definition.scopes.includes(scope))) return null;
  }
  return variant;
}

/** The access modes this app's own server supports. Read-write is always available. */
export function connectorAccessModes(definition: ConnectorDefinition): ConnectorAccess[] {
  return connectorReadOnlyVariant(definition) ? ["read-only", "read-write"] : ["read-write"];
}

/** The MCP address that carries the chosen access mode. Callers check `endpoint.kind` first. */
export function connectorEndpointUrl(
  definition: ConnectorDefinition,
  access: ConnectorAccess,
): string | null {
  if (definition.endpoint.kind !== "mcp") return null;
  if (access === "read-only") {
    const variant = connectorReadOnlyVariant(definition);
    if (variant?.url) return variant.url;
  }
  return definition.endpoint.url;
}

/** The OAuth scopes requested for the chosen access mode. */
export function connectorScopes(
  definition: ConnectorDefinition,
  access: ConnectorAccess,
): readonly string[] {
  if (access === "read-only") {
    const variant = connectorReadOnlyVariant(definition);
    if (variant?.scopes) return variant.scopes;
  }
  return definition.scopes;
}

/**
 * Addresses an app was listed at in a released version. A saved server still at one is the one
 * this feature added, so it may be replaced or removed. New connections never use these.
 */
const FORMER_ADDRESSES: Readonly<Record<string, readonly string[]>> = {
  // Released in 0.2.2. The vendor redirects it to the address with a trailing slash.
  mem0: ["https://mcp.mem0.ai/mcp"],
};

/** True when a saved server address is one this catalogue entry has used. */
export function isConnectorAddress(definition: ConnectorDefinition, url: string | null): boolean {
  if (definition.endpoint.kind !== "mcp" || url === null) return false;
  const readOnlyUrl = connectorReadOnlyVariant(definition)?.url;
  return (
    url === definition.endpoint.url ||
    (readOnlyUrl !== undefined && url === readOnlyUrl) ||
    (FORMER_ADDRESSES[definition.id]?.includes(url) ?? false)
  );
}

/** An https URL with no user info, query or fragment. Never executed; a catalogue claim only. */
export function isSafeConnectorUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.hostname.length > 0
    );
  } catch {
    return false;
  }
}
