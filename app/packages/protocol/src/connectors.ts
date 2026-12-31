// Connector catalogue and connected-account status (ADR-0161, owner decision 2026-11-25).
//
// A connector definition is bundled static data. It names an app, the vendor's own documented
// tool endpoint, the auth styles that endpoint documents, and risk/kind hints used by the
// ADR-0160 action classifier. It never carries a credential, a header value, an enabled state or
// an approval decision.
//
// COMPAT(connectors): added in Amble v0.1.x staging. A client must gate on
// `server_info.features.connectors`; a host without the flag ignores every message here.
// Remove the gate after 2027-11-25 once the supported host floor includes connectors.
import { z } from "zod";

const Id = z.string().min(1).max(200);

/** An https address with no user info, so a client never opens anything else from the catalogue. */
function isHttpsUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password;
  } catch {
    return false;
  }
}

export const ConnectorAuthKindSchema = z.enum(["oauth2", "api-key", "bearer-token"]);
export type ConnectorAuthKind = z.infer<typeof ConnectorAuthKindSchema>;

export const ConnectorAvailabilitySchema = z.enum([
  "general",
  "preview",
  "requires-app-registration",
]);
export type ConnectorAvailability = z.infer<typeof ConnectorAvailabilitySchema>;

export const ConnectorRiskKindSchema = z.enum([
  "read",
  "write",
  "delete",
  "send",
  "share",
  "pay",
  "credential_change",
  "other",
]);
export type ConnectorRiskKind = z.infer<typeof ConnectorRiskKindSchema>;

/** A vendor-hosted remote MCP server, or a documented HTTP API base. Only MCP is executable here. */
export const ConnectorToolEndpointSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("mcp"),
    transport: z.enum(["http", "sse"]),
    url: z.string().max(2000),
  }),
  z.object({
    kind: z.literal("http"),
    baseUrl: z.string().max(2000),
  }),
]);
export type ConnectorToolEndpoint = z.infer<typeof ConnectorToolEndpointSchema>;

export const ConnectorApiKeySchema = z.object({
  /** The documented header form. The definition never contains the value. */
  header: z.enum(["authorization-bearer", "x-api-key"]),
  /** Vendor page where the Owner creates the key. */
  hintUrl: z.string().max(500),
  /** Optional documented endpoint used by Test for key auth. */
  testUrl: z.string().max(2000).nullable(),
});

export const ConnectorDefinitionSchema = z.object({
  id: z
    .string()
    .min(2)
    .max(60)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: z.string().min(1).max(80),
  category: z.string().min(1).max(40),
  description: z.string().min(1).max(300),
  /** Vendor documentation page for the endpoint and auth. */
  docsUrl: z.string().max(500),
  /** Where this entry was verified: repository record or vendor docs. */
  source: z.string().min(1).max(500),
  /** Initials only. No hotlinked logo, no vendor mark (ADR-0161 licensing task 5). */
  monogram: z.string().min(1).max(3),
  availability: ConnectorAvailabilitySchema,
  authKinds: z.array(ConnectorAuthKindSchema).min(1).max(3),
  /** The vendor requires the client to supply its own OAuth application. */
  requiresOwnOAuthClient: z.boolean(),
  scopes: z.array(z.string().min(1).max(300)).max(50),
  endpoint: ConnectorToolEndpointSchema,
  /** Present only when the vendor documents key auth. */
  apiKey: ConnectorApiKeySchema.nullable(),
  /** Risk/kind hints for ADR-0160. A hint can only make a tool stricter, never safer. */
  kindHints: z.array(ConnectorRiskKindSchema).min(1).max(8),
  /**
   * COMPAT(connectorCatalogHints): added 2026-12-05. Optional so an older host parses; a client
   * falls back to its own lists when absent. Remove after 2027-12-05.
   * Position in the Popular row: 1 is first. Absent means the app is not suggested.
   */
  featuredRank: z.number().int().min(1).max(100).optional(),
  /** Where the person creates the OAuth application the vendor requires. Absent: docsUrl. */
  consoleUrl: z
    .string()
    .max(500)
    .url()
    .refine(isHttpsUrl, "consoleUrl must be an https URL without credentials")
    .optional(),
});
export type ConnectorDefinition = z.infer<typeof ConnectorDefinitionSchema>;

export const ConnectorAccountStateSchema = z.enum([
  "not-connected",
  "pending",
  "connected",
  "needs-sign-in",
  "failed",
]);
export type ConnectorAccountState = z.infer<typeof ConnectorAccountStateSchema>;

/**
 * Public summary for one saved account under a connector. It deliberately has no token, key,
 * header or secret field, and no vendor account identifier.
 */
export const ConnectorAccountItemSchema = z.object({
  accountId: z.string().min(1).max(40),
  isDefault: z.boolean(),
  /** Optional owner-chosen display label (e.g. "Work"). Never a secret. */
  label: z.string().min(1).max(80).optional(),
  state: ConnectorAccountStateSchema,
  authKind: ConnectorAuthKindSchema.optional(),
  connectedAt: z.number().optional(),
  lastTestedAt: z.number().optional(),
  verified: z.boolean(),
  keySaved: z.boolean(),
  managedServer: z.boolean(),
  /** Managed MCP server name for this account (`amble-connector-<id>` or with `--<accountId>`). */
  serverName: z.string().max(120).optional(),
  clientId: z.string().max(500).optional(),
  clientReusable: z.boolean().optional(),
  callbackPort: z.number().int().min(1024).max(65535).optional(),
  deviceSignIn: z
    .object({
      installUrl: z.string().max(500).refine(isHttpsUrl).optional(),
      prompt: z
        .object({
          userCode: z.string().min(1).max(40),
          verificationUri: z.string().max(500).refine(isHttpsUrl),
          expiresAt: z.number(),
        })
        .optional(),
    })
    .optional(),
});
export type ConnectorAccountItem = z.infer<typeof ConnectorAccountItemSchema>;

/**
 * Owner-visible account state. It deliberately has no token, key, header or secret field, and
 * no vendor account identifier.
 */
export const ConnectorAccountSummarySchema = z.object({
  connectorId: z.string().max(60),
  state: ConnectorAccountStateSchema,
  /** The auth style this account uses, when one is saved. */
  authKind: ConnectorAuthKindSchema.optional(),
  connectedAt: z.number().optional(),
  lastTestedAt: z.number().optional(),
  /** True only after a successful test or a completed sign-in. Saved is not verified. */
  verified: z.boolean(),
  /** A key is stored on the host. Never the key itself. */
  keySaved: z.boolean(),
  /** True when the registry entry was created by this feature and may be removed on delete. */
  managedServer: z.boolean(),
  /**
   * COMPAT(connectorMultiAccount): added 2026-12-28. All saved accounts for this connector.
   * Clients fall back to the top-level fields when absent on older hosts.
   */
  accounts: z.array(ConnectorAccountItemSchema).max(20).optional(),
  /**
   * COMPAT(connectorOauthOptions): added 2026-12-05. A client must gate on
   * `server_info.features.connectorOauthOptions`. Remove the gate after 2027-12-05.
   * The OAuth client ID the person entered, kept while sign-in is open or has not finished. It is
   * not a secret. The client secret is never part of this summary.
   */
  clientId: z.string().max(500).optional(),
  /** The host can start sign-in again with the client it kept, so nothing needs retyping. */
  clientReusable: z.boolean().optional(),
  /** The fixed loopback port the last sign-in asked for. Absent: the host picked a free port. */
  callbackPort: z.number().int().min(1024).max(65535).optional(),
  /**
   * COMPAT(connectorDeviceSignIn): added 2026-12-15. Present only when the host can sign in to
   * this app with a short code; its presence is the capability, so a client sends
   * `deviceSignIn` on a connect only after seeing it. Remove the note after 2027-12-15.
   */
  deviceSignIn: z
    .object({
      /** Where the person chooses what the app may see, such as repositories. */
      installUrl: z.string().max(500).refine(isHttpsUrl).optional(),
      /** Present while a sign-in is waiting for the person to enter the code. */
      prompt: z
        .object({
          userCode: z.string().min(1).max(40),
          verificationUri: z.string().max(500).refine(isHttpsUrl),
          expiresAt: z.number(),
        })
        .optional(),
    })
    .optional(),
});
export type ConnectorAccountSummary = z.infer<typeof ConnectorAccountSummarySchema>;

export const ConnectorRowSchema = z.object({
  definition: ConnectorDefinitionSchema,
  account: ConnectorAccountSummarySchema,
});
export type ConnectorRow = z.infer<typeof ConnectorRowSchema>;

export const CONNECTORS_CATALOG_REQUEST_TYPE = "connectors.catalog.request" as const;
export const CONNECTORS_CATALOG_RESPONSE_TYPE = "connectors.catalog.response" as const;
export const CONNECTORS_ACCOUNT_REQUEST_TYPE = "connectors.account.request" as const;
export const CONNECTORS_ACCOUNT_RESPONSE_TYPE = "connectors.account.response" as const;
export const CONNECTORS_COMPOSIO_REQUEST_TYPE = "connectors.composio.request" as const;
export const CONNECTORS_COMPOSIO_RESPONSE_TYPE = "connectors.composio.response" as const;

export const ConnectorsCatalogRequestSchema = z.object({
  type: z.literal(CONNECTORS_CATALOG_REQUEST_TYPE),
  requestId: Id,
  /**
   * COMPAT(connectorsExtended): added 2026-11-26. The sender accepts more than 200 entries.
   * Without it the host sends the first 200. Remove after 2027-11-26.
   */
  extended: z.boolean().optional(),
});

export const ConnectorsCatalogResponseSchema = z.object({
  type: z.literal(CONNECTORS_CATALOG_RESPONSE_TYPE),
  payload: z.object({
    requestId: Id,
    connectors: z.array(ConnectorRowSchema).max(1000),
    /** Owner-only tier label for the add-on. The baseline catalogue has no third party. */
    composioAvailable: z.boolean(),
    diagnostic: z.string().max(200).optional(),
  }),
});

export const ConnectorAccountActionSchema = z.enum([
  "connect",
  "test",
  "refresh",
  "disconnect",
  "delete",
]);
export type ConnectorAccountAction = z.infer<typeof ConnectorAccountActionSchema>;

export const ConnectorsAccountRequestSchema = z.object({
  type: z.literal(CONNECTORS_ACCOUNT_REQUEST_TYPE),
  requestId: Id,
  connectorId: z.string().min(2).max(60),
  action: ConnectorAccountActionSchema,
  /** Required for an api-key/bearer connect. Write-only: never returned or logged. */
  key: z.string().min(1).max(20_000).optional(),
  /** Only for a connector whose vendor requires the client's own OAuth application. */
  clientId: z.string().min(1).max(500).optional(),
  clientSecret: z.string().min(1).max(2000).optional(),
  /**
   * COMPAT(connectorOauthOptions): see the account summary. A fixed loopback port for the
   * sign-in return address. Absent: the host picks a free port. A busy port is an error; the
   * host never falls back to another one.
   */
  callbackPort: z.number().int().min(1024).max(65535).optional(),
  /** Sign in with the client the host kept instead of a typed one. Needs no clientId. */
  reuseClient: z.boolean().optional(),
  /** COMPAT(connectorDeviceSignIn): see the account summary. Sign in with a short code. */
  deviceSignIn: z.boolean().optional(),
  /**
   * COMPAT(connectorMultiAccount): added 2026-12-28. Targets one saved account under this
   * connector. Absent targets the default account.
   */
  accountId: z.string().min(1).max(40).optional(),
  /** Optional non-secret display label (e.g. "Work") when connecting or adding an account. */
  accountLabel: z.string().max(80).optional(),
  /** When true with action "connect", creates an additional account instead of replacing default. */
  addAccount: z.boolean().optional(),
});

export const ConnectorsAccountResponseSchema = z.object({
  type: z.literal(CONNECTORS_ACCOUNT_RESPONSE_TYPE),
  payload: z.object({
    requestId: Id,
    connectorId: z.string().max(60),
    ok: z.boolean(),
    account: ConnectorAccountSummarySchema,
    /** Present when the request was refused or the action failed. */
    diagnostic: z.string().max(100).optional(),
  }),
});

export const ComposioAddonActionSchema = z.enum([
  "status",
  "test",
  "enable",
  "disable",
  "consent",
  "revoke-consent",
]);
export type ComposioAddonAction = z.infer<typeof ComposioAddonActionSchema>;

export const ConnectorsComposioRequestSchema = z.object({
  type: z.literal(CONNECTORS_COMPOSIO_REQUEST_TYPE),
  requestId: Id,
  action: ComposioAddonActionSchema,
  /** The Owner's own Composio API key. Write-only. */
  apiKey: z.string().min(1).max(20_000).optional(),
  /** Must be true on enable; records that the disclosure was shown. */
  acknowledgeDisclosure: z.boolean().optional(),
  /** The catalogue app a per-app brokered-call consent applies to. */
  connectorId: z.string().min(2).max(60).optional(),
});

/**
 * Result of the explicit key check (ADR-0161 add-on rule 2). `reachable` means the pinned API
 * origin answered an authenticated request; it is not proof any app account is connected.
 */
export const ComposioKeyStateSchema = z.enum([
  "unknown",
  "reachable",
  "unauthorized",
  "offline",
  "incompatible",
]);
export type ComposioKeyState = z.infer<typeof ComposioKeyStateSchema>;

/**
 * Whether a brokered call could be made. `awaiting-owner-signoff` is the shipped state: the
 * add-on can hold a key and per-app consent, but no brokered call runs until the Owner records
 * the threat-model sign-off described in docs/security/threat-model.md.
 */
export const ComposioBrokeredCallsSchema = z.enum(["disabled", "awaiting-owner-signoff", "ready"]);
export type ComposioBrokeredCalls = z.infer<typeof ComposioBrokeredCallsSchema>;

export const ComposioAppConsentSchema = z.object({
  connectorId: z.string().max(60),
  /** When the Owner confirmed that this app's data passes through Composio. */
  acknowledgedAt: z.number(),
});
export type ComposioAppConsent = z.infer<typeof ComposioAppConsentSchema>;

export const ComposioAddonStatusSchema = z.object({
  /** Always shipped, always disabled until the Owner enables it with their own key. */
  enabled: z.boolean(),
  keySaved: z.boolean(),
  /** Pinned API origin. A change clears consent. */
  baseUrl: z.string().max(300),
  disclosureVersion: z.string().max(40),
  /** Present on the status response; the panel shows it before enabling. */
  disclosure: z.string().max(2000),
  /** COMPAT(connectorsComposio): added 2026-11-26. Optional so an older host parses. */
  keyState: ComposioKeyStateSchema.optional(),
  lastTestedAt: z.number().optional(),
  brokeredCalls: ComposioBrokeredCallsSchema.optional(),
  /** Whether the Owner's threat-model sign-off record is present right now. */
  brokerSignoffPresent: z.boolean().optional(),
  consents: z.array(ComposioAppConsentSchema).max(200).optional(),
});

export const ConnectorsComposioResponseSchema = z.object({
  type: z.literal(CONNECTORS_COMPOSIO_RESPONSE_TYPE),
  payload: z.object({
    requestId: Id,
    ok: z.boolean(),
    status: ComposioAddonStatusSchema,
    diagnostic: z.string().max(100).optional(),
  }),
});

// COMPAT(connectorAgentApps): added 2026-11-26 (ADR-0333). A client must gate on
// `server_info.features.connectorAgentApps`. Remove the gate after 2027-11-26.
export const CONNECTORS_AGENT_APPS_REQUEST_TYPE = "connectors.agent_apps.list.request" as const;
export const CONNECTORS_AGENT_APPS_RESPONSE_TYPE = "connectors.agent_apps.list.response" as const;

/**
 * Whether one agent's running conversation has a connected app's tools, from the launch the
 * host captured for that conversation:
 * - `ready`: the app's server was in the launch.
 * - `reload`: the conversation started without it; a reload starts one that has it.
 * - `not-running`: no conversation is running, so the host cannot say yet.
 * - `unsupported`: this agent never receives the computer's app servers.
 */
export const ConnectorAgentAppLaunchSchema = z.enum([
  "ready",
  "reload",
  "not-running",
  "unsupported",
]);
export type ConnectorAgentAppLaunch = z.infer<typeof ConnectorAgentAppLaunchSchema>;

export const ConnectorAgentAppSchema = z.object({
  connectorId: z.string().max(60),
  name: z.string().max(80),
  launch: ConnectorAgentAppLaunchSchema,
});
export type ConnectorAgentApp = z.infer<typeof ConnectorAgentAppSchema>;

export const ConnectorsAgentAppsRequestSchema = z.object({
  type: z.literal(CONNECTORS_AGENT_APPS_REQUEST_TYPE),
  requestId: Id,
  agentId: z.string().min(1).max(200),
});

export const ConnectorsAgentAppsResponseSchema = z.object({
  type: z.literal(CONNECTORS_AGENT_APPS_RESPONSE_TYPE),
  payload: z.object({
    requestId: Id,
    agentId: z.string().max(200),
    /** Connected apps only. No endpoint, header, token or key. */
    apps: z.array(ConnectorAgentAppSchema).max(1000),
    diagnostic: z.string().max(100).optional(),
  }),
});

// COMPAT(connectorTools): added 2026-11-26 (ADR-0334). A client must gate on
// `server_info.features.connectorTools`. Remove the gate after 2027-11-26.
export const CONNECTORS_TOOLS_REQUEST_TYPE = "connectors.tools.list.request" as const;
export const CONNECTORS_TOOLS_RESPONSE_TYPE = "connectors.tools.list.response" as const;
export const CONNECTORS_AVAILABILITY_REQUEST_TYPE = "connectors.availability.request" as const;
export const CONNECTORS_AVAILABILITY_RESPONSE_TYPE = "connectors.availability.response" as const;

/** One tool a connected app's server reports. Listing only: nothing here runs or approves it. */
export const ConnectorToolSummarySchema = z.object({
  name: z.string().max(100),
  title: z.string().max(120).optional(),
  description: z.string().max(300).optional(),
  /** Optional MCP annotation hints reported by the server, used only to group tools conservatively. */
  readOnlyHint: z.boolean().optional(),
  destructiveHint: z.boolean().optional(),
});
export type ConnectorToolSummary = z.infer<typeof ConnectorToolSummarySchema>;

export const ConnectorsToolsRequestSchema = z.object({
  type: z.literal(CONNECTORS_TOOLS_REQUEST_TYPE),
  requestId: Id,
  connectorId: z.string().min(2).max(60),
  /** Optional saved account id whose managed server is queried. */
  accountId: z.string().min(1).max(40).optional(),
});

export const ConnectorsToolsResponseSchema = z.object({
  type: z.literal(CONNECTORS_TOOLS_RESPONSE_TYPE),
  payload: z.object({
    requestId: Id,
    connectorId: z.string().max(60),
    /** At most 128; no endpoint, header, token, key or input schema. */
    tools: z.array(ConnectorToolSummarySchema).max(128),
    /** The server had more tools, or some were left out, than this list shows. */
    partial: z.boolean(),
    diagnostic: z.string().max(100).optional(),
  }),
});

// COMPAT(connectorAgentAvailability): added 2026-12-28. Owner-only per-agent connector
// availability switch enforced at launch and runtime tool calls.
export const ConnectorAvailabilityFileStateSchema = z.enum(["missing", "ok", "unreadable"]);
export type ConnectorAvailabilityFileState = z.infer<typeof ConnectorAvailabilityFileStateSchema>;

export const ConnectorsAvailabilityOperationSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("get") }),
  z.object({
    op: z.literal("set"),
    connectorId: z.string().min(1).max(64),
    enabled: z.boolean(),
  }),
]);

export const ConnectorsAvailabilityRequestSchema = z.object({
  type: z.literal(CONNECTORS_AVAILABILITY_REQUEST_TYPE),
  requestId: Id,
  agentId: z.string().min(1).max(200),
  operation: ConnectorsAvailabilityOperationSchema,
});

export const ConnectorsAvailabilityResponseSchema = z.object({
  type: z.literal(CONNECTORS_AVAILABILITY_RESPONSE_TYPE),
  payload: z.object({
    requestId: Id,
    agentId: z.string().max(200),
    /** True when the host can enforce hiding and blocking connector tools for this agent. */
    enforceable: z.boolean(),
    /** Present when enforceable is false (e.g. provider without MCP or Bot-isolated launch). */
    reason: z.enum(["unsupported_provider", "withheld", "unknown_agent"]).optional(),
    /** Connector IDs explicitly turned off for this agent. Default is available (empty). */
    disabledConnectorIds: z.array(z.string().max(64)).max(500),
    fileState: ConnectorAvailabilityFileStateSchema,
    diagnostic: z.string().max(100).optional(),
  }),
});

export type ConnectorsAvailabilityRequest = z.infer<typeof ConnectorsAvailabilityRequestSchema>;
export type ConnectorsAvailabilityResponse = z.infer<typeof ConnectorsAvailabilityResponseSchema>;
export type ConnectorsToolsRequest = z.infer<typeof ConnectorsToolsRequestSchema>;
export type ConnectorsToolsResponse = z.infer<typeof ConnectorsToolsResponseSchema>;
export type ConnectorsAgentAppsRequest = z.infer<typeof ConnectorsAgentAppsRequestSchema>;
export type ConnectorsAgentAppsResponse = z.infer<typeof ConnectorsAgentAppsResponseSchema>;
export type ConnectorsCatalogRequest = z.infer<typeof ConnectorsCatalogRequestSchema>;
export type ConnectorsCatalogResponse = z.infer<typeof ConnectorsCatalogResponseSchema>;
export type ConnectorsAccountRequest = z.infer<typeof ConnectorsAccountRequestSchema>;
export type ConnectorsAccountResponse = z.infer<typeof ConnectorsAccountResponseSchema>;
export type ConnectorsComposioRequest = z.infer<typeof ConnectorsComposioRequestSchema>;
export type ConnectorsComposioResponse = z.infer<typeof ConnectorsComposioResponseSchema>;
export type ComposioAddonStatus = z.infer<typeof ComposioAddonStatusSchema>;
export type ComposioAddonRequest = ConnectorsComposioRequest;
