/**
 * Curated presets for adding a Bot connection (Stage 7, ADR-0161 decision 1).
 *
 * Bundled data only. A preset names an app, the address of the app vendor's own remote MCP
 * server, how that server authenticates, and what the app can read or change. It carries no
 * credential, no header or environment name, no permission and no enabled or "ask first"
 * state. Choosing one only pre-fills the existing add-server sheet (the Tools owner); the
 * Owner reviews and saves it there, and tokens go through the existing host custody path.
 *
 * Every URL below is verifiable from a local source named in `source`. Apps that are not
 * verifiable are listed in PRESETS_NOT_INCLUDED instead of being guessed. See
 * docs/implementation/stage7-presets-20261122.md.
 */
export type PresetAuthKind = "oauth" | "bearer-token" | "api-key" | "optional-key" | "none";

/** Fixed vocabulary so each capability has one translated label. */
export type PresetCapabilityId =
  | "search"
  | "readWeb"
  | "readPages"
  | "readRepositories"
  | "readIssues"
  | "changePages";

export interface ConnectionPreset {
  id: string;
  name: string;
  /** The app vendor's own host. The saved server is recognised by this host and path. */
  officialHost: string;
  /** https, no user info, query or fragment. The draft's URL. */
  url: string;
  /** Paths (without a trailing slash) that count as this preset when matching saved servers. */
  paths: readonly string[];
  auth: PresetAuthKind;
  reads: readonly PresetCapabilityId[];
  /** Empty when the preset's address is a read-only endpoint. */
  writes: readonly PresetCapabilityId[];
  /** Vendor page, for the record. Not opened by the picker. */
  documentationUrl: string;
  /** Where the address and auth kind were verified. Not shown to the person. */
  source: string;
}

export const CONNECTION_PRESETS: readonly ConnectionPreset[] = [
  {
    id: "notion",
    name: "Notion",
    officialHost: "mcp.notion.com",
    url: "https://mcp.notion.com/mcp",
    paths: ["/mcp"],
    auth: "oauth",
    reads: ["search", "readPages"],
    writes: ["changePages"],
    documentationUrl: "https://developers.notion.com/guides/mcp/build-mcp-client",
    source:
      "Host mcp.notion.com, OAuth with dynamic client registration, reads and writes, no read-only scope",
  },
  {
    id: "github",
    name: "GitHub",
    officialHost: "api.githubcopilot.com",
    url: "https://api.githubcopilot.com/mcp/readonly",
    paths: ["/mcp", "/mcp/readonly"],
    auth: "bearer-token",
    reads: ["readRepositories", "readIssues"],
    writes: [],
    documentationUrl: "https://github.com/github/github-mcp-server",
    source:
      "app/packages/app/src/features/work-tracking/task-connections/catalog.ts and README (read-only endpoint, personal access token)",
  },
  {
    id: "linear",
    name: "Linear",
    officialHost: "mcp.linear.app",
    url: "https://mcp.linear.app/mcp/readonly",
    paths: ["/mcp", "/mcp/readonly", "/sse"],
    auth: "bearer-token",
    reads: ["readIssues"],
    writes: [],
    documentationUrl: "https://linear.app/docs/mcp",
    source:
      "app/packages/app/src/features/work-tracking/task-connections/catalog.ts and README (read-only endpoint, bearer or API key)",
  },
  {
    id: "exa",
    name: "Exa",
    officialHost: "mcp.exa.ai",
    url: "https://mcp.exa.ai/mcp",
    paths: ["/mcp"],
    auth: "optional-key",
    reads: ["search", "readWeb"],
    writes: [],
    documentationUrl: "https://exa.ai/docs/reference/exa-mcp",
    source:
      "Address and docs URL; keyless free entry, keyed entry sends x-api-key",
  },
  {
    id: "parallel",
    name: "Parallel Search",
    officialHost: "search.parallel.ai",
    url: "https://search.parallel.ai/mcp",
    paths: ["/mcp"],
    auth: "optional-key",
    reads: ["search", "readWeb"],
    writes: [],
    documentationUrl: "https://docs.parallel.ai/integrations/mcp/search-mcp",
    source:
      "Address, anonymous entry and bearer-key entry; search and page-reading tools only",
  },
];

/** Apps considered and left out. Reasons are for maintainers, not for display. */
export const PRESETS_NOT_INCLUDED: readonly { id: string; reason: string }[] = [
  {
    id: "google-drive",
    reason:
      "Address appears only in a third-party test fixture and the sign-in route (own client registration) is not verifiable locally.",
  },
  {
    id: "figma",
    reason:
      "Figma limits remote access to approved clients and Amble is not approved (task-connections README).",
  },
  {
    id: "sentry",
    reason: "Address appears only in this repository's own test fixtures; no vendor source local.",
  },
  {
    id: "deepwiki",
    reason:
      "Address appears only in a third-party test fixture; no vendor or documentation source local.",
  },
  {
    id: "fireflies",
    reason:
      "Address appears only in a third-party test fixture; no vendor or documentation source local.",
  },
  { id: "slack", reason: "No vendor remote MCP address in any local source." },
  {
    id: "gmail",
    reason:
      "Only a Composio-hosted address appears in local sources. ADR-0161 keeps Composio out of the baseline.",
  },
];

/** A preset URL must be https with no credentials, query or fragment (ADR-0161 decision 5). */
export function isPresetUrlValid(value: string): boolean {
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
