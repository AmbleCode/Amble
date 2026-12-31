import { z } from "zod";

/**
 * Credential pool RPC (ADR-0208): accounts and keys per provider. Requests and
 * responses never carry a stored token. `add-key` carries the new key once, inbound only.
 * Gate the UI on `server_info.features.credentialPool`; do not probe by sending requests.
 */
const Id = z.string().min(1).max(200);
const Provider = z.string().min(1).max(100);

export const CREDENTIAL_POOL_STRATEGIES = [
  "fill_first",
  "round_robin",
  "least_used",
  "random",
] as const;
export const PoolStrategySchema = z.enum(CREDENTIAL_POOL_STRATEGIES);

/** Providers with an in-app sign-in (`auth add <provider> --type oauth`). */
export const POOL_LOGIN_PROVIDERS = ["anthropic", "openai-codex"] as const;
export const PoolLoginProviderSchema = z.enum(POOL_LOGIN_PROVIDERS);

// The two summaries are named types so the combined outbound message type stays within what
// the compiler can write into a declaration file.

/** The saved connection behind an entry, so one list can offer every action on the account. */
export interface PoolConnectionSummary {
  id: string;
  /** Saved-key source id, or the native agent of a signed-in account. */
  provider: string;
  kind: "key" | "account";
  enabled: boolean;
  /** The agent's own CLI holds this sign-in, so signing in again happens there. */
  cliSignIn: boolean;
  /** An account copied from another computer by an earlier release. */
  copiedLogin?: boolean;
  /** A provider copy: an account with its own provider settings. */
  providerCopy?: boolean;
  /** Removing this copy also deletes the folder that holds its sign-in. */
  ownsSignInFolder?: boolean;
}

export const PoolConnectionSummarySchema: z.ZodType<PoolConnectionSummary> = z.object({
  id: Id,
  provider: z.string().max(100),
  kind: z.enum(["key", "account"]),
  enabled: z.boolean(),
  cliSignIn: z.boolean(),
  copiedLogin: z.boolean().optional(),
  providerCopy: z.boolean().optional(),
  ownsSignInFolder: z.boolean().optional(),
});

export interface PoolEntrySummary {
  id: string;
  provider: string;
  label: string;
  /**
   * The signed-in account's email, so a renamed login still shows whose it is. Absent on a host
   * that predates it (ADR-0344) and for keys.
   */
  email?: string;
  authType: "api_key" | "oauth";
  /** Where the entry came from: `manual`, `manual:oauth`, `env:VAR`, `claude_code`, `device_code`. */
  source: string;
  priority: number;
  status: "ok" | "exhausted" | "dead";
  /** Epoch ms a benched entry is usable again. */
  exhaustedUntil?: number;
  /** Models benched on this entry alone. */
  benchedModels?: string[];
  requestCount: number;
  /** The token belongs to another tool or the environment and is read on demand. */
  borrowed: boolean;
  /** Another entry in this pool is the same underlying account. */
  duplicateOf?: string;
  /** Last failure reason code, such as `rate`, `billing`, `terminal-authentication`. */
  lastErrorReason?: string;
  connection?: PoolConnectionSummary;
}

export const PoolEntrySummarySchema: z.ZodType<PoolEntrySummary> = z.object({
  id: Id,
  provider: Provider,
  label: z.string().max(200),
  email: z.string().max(320).optional(),
  authType: z.enum(["api_key", "oauth"]),
  source: z.string().max(120),
  priority: z.number().int(),
  status: z.enum(["ok", "exhausted", "dead"]),
  exhaustedUntil: z.number().optional(),
  benchedModels: z.array(z.string().max(200)).max(50).optional(),
  requestCount: z.number().int(),
  borrowed: z.boolean(),
  duplicateOf: Id.optional(),
  lastErrorReason: z.string().max(60).optional(),
  connection: PoolConnectionSummarySchema.optional(),
});

export const PoolLoginSchema = z.object({
  flowId: Id,
  /** `code`: open the URL, approve, paste the code. `device`: enter the user code at the URL. */
  kind: z.enum(["code", "device"]),
  url: z.string().max(2000),
  userCode: z.string().max(100).optional(),
  intervalSeconds: z.number().optional(),
});

export const PoolHermesSchema = z.object({
  /** A Hermes store was found at the usual location. */
  found: z.boolean(),
  rows: z.number().int().optional(),
  skippedBorrowed: z.number().int().optional(),
  strategies: z.number().int().optional(),
  added: z.number().int().optional(),
  skippedDuplicates: z.number().int().optional(),
});

export const ProviderPoolRequestSchema = z.discriminatedUnion("operation", [
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("list"),
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("add-key"),
    provider: Provider,
    label: z.string().trim().min(1).max(100),
    apiKey: z.string().trim().min(1).max(4096),
    baseUrl: z.string().trim().max(500).optional(),
    priority: z.number().int().min(0).max(100).optional(),
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("login-start"),
    provider: PoolLoginProviderSchema,
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("login-finish"),
    flowId: Id,
    /** The `code#state` shown after approving an Anthropic sign-in. Absent for a device flow poll. */
    code: z.string().trim().max(4096).optional(),
    label: z.string().trim().max(100).optional(),
    priority: z.number().int().min(0).max(100).optional(),
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("remove"),
    provider: Provider,
    id: Id,
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("replace"),
    provider: Provider,
    /** The saved login to replace. */
    id: Id,
    /** The provider copy, already signed in, that takes its place. */
    connectionId: Id,
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("move"),
    provider: Provider,
    id: Id,
    position: z.number().int().min(0).max(100),
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("reset"),
    provider: Provider,
    id: Id.optional(),
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("refresh"),
    provider: Provider,
    id: Id,
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("set-strategy"),
    provider: Provider,
    strategy: PoolStrategySchema,
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("set-adopt"),
    enabled: z.boolean(),
    /**
     * With `enabled`, the person has read the warning and allows the host to copy the access token
     * of a Keychain sign-in into a private file in its account folder. Ignored by an older host.
     */
    allowKeychainCopy: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("provider.pool.request"),
    requestId: Id,
    operation: z.literal("import-hermes"),
    /** `false` previews what would be imported; `true` imports it. */
    apply: z.boolean(),
  }),
]);

export const ProviderPoolResponseSchema = z.object({
  type: z.literal("provider.pool.response"),
  payload: z.object({
    requestId: Id,
    entries: z.array(PoolEntrySummarySchema).max(1000),
    strategies: z.record(Provider, PoolStrategySchema),
    adoptExternalLogins: z.boolean(),
    /**
     * Sent by a Mac whose Claude Code sign-in may be in the Keychain: `needs-approval` until the
     * person allows the copy, then `allowed`. Absent otherwise and from an older host.
     */
    keychainCopy: z.enum(["needs-approval", "allowed"]).optional(),
    /** Entries carry `connection`. Absent on a host that predates it. */
    describesConnections: z.boolean().optional(),
    /**
     * The host signs a provider copy in to its own folder and supports `replace`, so new sign-ins
     * can be copies. Absent on a host that predates it.
     */
    replacesAccounts: z.boolean().optional(),
    /**
     * Saved connection ids in the order a new chat should try them: this computer's order and
     * rotation, with accounts that can serve now first. Absent on a host that predates it.
     */
    startOrder: z.array(z.string().max(200)).max(1000).optional(),
    login: PoolLoginSchema.optional(),
    /** Set by `login-finish` while a device sign-in is waiting for approval. */
    loginStatus: z.enum(["pending", "added"]).optional(),
    hermes: PoolHermesSchema.optional(),
    diagnostic: z.string().max(500).optional(),
  }),
});

export type ProviderPoolRequest = z.infer<typeof ProviderPoolRequestSchema>;
export type ProviderPoolResponse = z.infer<typeof ProviderPoolResponseSchema>;
export type ProviderPoolInput = ProviderPoolRequest extends infer R
  ? R extends { type: unknown; requestId: unknown }
    ? Omit<R, "type" | "requestId">
    : never
  : never;

/**
 * Pushed to a computer-managing session when a signed-in account's health changes: a sign-in
 * that can no longer refresh becomes `stale`, and `healthy` follows once it works again. Only
 * a change is pushed; `provider.pool.request` `list` remains the snapshot for a new session.
 * Never carries a token.
 */
export const ProviderAuthChangedMessageSchema = z.object({
  type: z.literal("provider.auth.changed"),
  payload: z.object({
    provider: Provider,
    entryId: Id,
    label: z.string().max(200),
    status: z.enum(["healthy", "stale"]),
    /** Failure reason code such as `terminal-authentication`; present when stale. */
    reason: z.string().max(60).optional(),
    checkedAt: z.number().int().nonnegative(),
  }),
});
export type ProviderAuthChangedMessage = z.infer<typeof ProviderAuthChangedMessageSchema>;
