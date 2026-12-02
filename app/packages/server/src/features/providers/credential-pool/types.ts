import { z } from "zod";

/**
 * Credential-pool entry. Portions Copyright (c) 2025 Nous Research (MIT; see
 * legal/third-party-notices.txt). An entry holds its own token pair. Borrowed sources (`env:*`,
 * `claude_code`) persist metadata and a fingerprint only; the token is read from its owner on
 * demand. `connectionId` is optional: it links an
 * entry to an Amble saved connection when one exists (Amble's launch layer turns an entry into
 * the environment or login home a vendor CLI needs).
 */

export const POOL_STATUSES = ["ok", "exhausted", "dead"] as const;
export type PoolEntryStatus = (typeof POOL_STATUSES)[number];

export const POOL_STRATEGIES = ["fill_first", "round_robin", "least_used", "random"] as const;
export type PoolStrategy = (typeof POOL_STRATEGIES)[number];

export const POOL_AUTH_TYPES = ["api_key", "oauth"] as const;
export type PoolAuthType = (typeof POOL_AUTH_TYPES)[number];

/**
 * Where an entry came from, free-form (`manual`, `manual:oauth`, `env:VAR`,
 * `claude_code`, `device_code`, `config:<name>`, `model_config`). `manual*` entries are never
 * pruned automatically; seeded sources are one entry per source.
 */
export const PoolSourceSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_.:@/-]+$/);

const ModelCooldown = z.object({
  /** Epoch ms the model is usable again. */
  until: z.number(),
  reason: z.string().max(40).optional(),
  statusCode: z.number().int().optional(),
});

export const PooledCredentialSchema = z.object({
  /** Six-character stable id used by reset/refresh/remove. */
  id: z.string().regex(/^[a-z0-9]{6}$/),
  /** Provider the entry belongs to, such as `anthropic`, `openai-codex`, `openrouter`. */
  provider: z.string().min(1).max(100),
  /** The Amble saved connection this entry mirrors, when there is one. */
  connectionId: z.string().min(1).max(200).optional(),
  /** An API key, or an OAuth access token. Absent for borrowed rows. */
  accessToken: z.string().min(1).max(20_000).optional(),
  /** The refresh token. */
  refreshToken: z.string().min(1).max(20_000).optional(),
  /** Codex `id_token`; the Codex CLI parses it for the account. */
  idToken: z.string().min(1).max(20_000).optional(),
  accountId: z.string().max(200).optional(),
  /** Expiry in milliseconds. */
  expiresAtMs: z.number().optional(),
  /** An API key stays bound to the address it was entered for. */
  baseUrl: z.string().max(500).optional(),
  label: z.string().min(1).max(200),
  /** The account's email, from the provider's own sign-in. Account data: never logged. */
  email: z.string().min(3).max(320).optional(),
  authType: z.enum(POOL_AUTH_TYPES),
  source: PoolSourceSchema,
  priority: z.number().int().min(0),
  lastStatus: z.enum(POOL_STATUSES).default("ok"),
  lastStatusAt: z.number().optional(),
  lastErrorCode: z.number().int().optional(),
  lastErrorReason: z.string().max(60).optional(),
  /** Epoch ms an `exhausted` entry is usable again: the provider reset time, else status time plus bench. */
  exhaustedUntil: z.number().optional(),
  /** Epoch ms of the last deliberate reset; a status older than this is ignored. */
  statusClearedAt: z.number().optional(),
  requestCount: z.number().int().min(0).default(0),
  modelCooldowns: z.record(z.string().min(1).max(200), ModelCooldown).default({}),
  /**
   * Stable non-secret identity of the underlying account (for example a hash of a decoded
   * principal), so two logins to one account are recognised. Never a token.
   */
  accountFingerprint: z.string().max(80).optional(),
  /** The pool, not the person, switched this entry's connection off. */
  heldOff: z.boolean().optional(),
  createdAt: z.number(),
});
export type PooledCredential = z.infer<typeof PooledCredentialSchema>;

export const PoolFileSchema = z.object({
  schemaVersion: z.literal(1),
  /** `credential_pool.<provider>[]`. */
  credentialPool: z.record(z.string().min(1).max(100), z.array(PooledCredentialSchema).max(100)),
  /** `credential_pool_strategies`. */
  strategies: z.record(z.string().min(1).max(100), z.enum(POOL_STRATEGIES)).default({}),
  /** Round-robin cursor per provider: id of the entry served last. */
  cursors: z.record(z.string().min(1).max(100), z.string()).default({}),
  /** `suppressed_sources`: removed seeded sources the loader must not re-create. */
  suppressedSources: z.record(z.string().min(1).max(100), z.array(z.string().max(120))).default({}),
  /** `auth.adopt_external_logins`. Off until the person turns it on. */
  adoptExternalLogins: z.boolean().default(false),
  /** The person allowed a Keychain sign-in's access token to be copied. Cleared with adoption. */
  keychainCopyAllowed: z.boolean().default(false),
});
export type PoolFile = z.infer<typeof PoolFileSchema>;

export const EMPTY_POOL_FILE: PoolFile = {
  schemaVersion: 1,
  credentialPool: {},
  strategies: {},
  cursors: {},
  suppressedSources: {},
  adoptExternalLogins: false,
  keychainCopyAllowed: false,
};
