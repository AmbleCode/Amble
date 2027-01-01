import { resolveHomeFolder } from "../../../server/home-folder.js";
import { existsSync, rmSync } from "node:fs";
import path from "node:path";
import { DIRECT_KEY_SOURCES } from "@getpaseo/protocol/direct-key-sources";
import type { MutableDaemonConfig, MutableDaemonConfigPatch } from "@getpaseo/protocol/messages";
import { appliedSecrets } from "../../safety/secret-redaction/index.js";
import {
  ensurePrivateDirectory,
  writePrivateFileAtomicSync,
} from "../../../server/private-files.js";
import { nativeAccountEnvironment } from "../provider-keys/index.js";
import {
  readClaudeCodeCredentials,
  readClaudeCodeLogin,
  type ExternalEnv,
} from "./external-credentials.js";
import type { CredentialPool } from "./pool.js";
import type { PooledCredential } from "./types.js";

/**
 * The launch step. Amble runs vendor CLIs, so a pooled credential becomes a saved connection the
 * CLI can use, and the existing switching, quota and model discovery work on it unchanged:
 *
 *   - OAuth login   a private native login home (`<provider>-accounts/cli-account-pool-<id>`) with
 *                   the token written where that CLI reads it, exposed as a `cli-account-*` profile.
 *   - API key       a `direct-key-pool-<id>` saved-key profile (inactive until verified, as every
 *                   saved key is).
 *
 * A projected home never receives a refresh token. The pool is the only refresher of its
 * credentials, so the CLI cannot rotate a single-use grant behind the pool's back; the
 * runtime refreshes ahead of expiry and projects again.
 */
export const POOL_ACCOUNT_PREFIX = "cli-account-pool-";
export const POOL_KEY_PREFIX = "direct-key-pool-";

export interface ProfileStore {
  get(): MutableDaemonConfig;
  patch(input: MutableDaemonConfigPatch): MutableDaemonConfig;
}

export interface ProjectionDeps extends ExternalEnv {
  pool: CredentialPool;
  store: ProfileStore;
  paseoHome: string;
}

export interface ProjectionResult {
  projected: string[];
  removed: string[];
  /** Entries with no usable launch path (unsupported provider, no resolvable token). */
  skipped: Array<{ entryId: string; reason: string }>;
}

interface ResolvedCredential {
  accessToken: string;
  refreshToken?: string;
  expiresAtMs?: number;
  idToken?: string;
  accountId?: string;
}

const NATIVE_FOR_PROVIDER: Readonly<Record<string, "claude" | "codex">> = {
  anthropic: "claude",
  "openai-codex": "codex",
};

/** A borrowed row's token is read from its owner on demand. */
export function resolveCredential(
  pool: CredentialPool,
  entry: PooledCredential,
  deps: ExternalEnv = {},
): ResolvedCredential | null {
  if (entry.source === "claude_code") {
    const creds = readClaudeCodeCredentials({ ...deps, adopt: pool.adoptsExternalLogins() });
    return creds
      ? {
          accessToken: creds.accessToken,
          ...(creds.refreshToken ? { refreshToken: creds.refreshToken } : {}),
          ...(creds.expiresAt ? { expiresAtMs: creds.expiresAt } : {}),
        }
      : null;
  }
  if (entry.source.startsWith("env:")) {
    const value = (deps.env ?? process.env)[entry.source.slice(4)]?.trim();
    return value ? { accessToken: value } : null;
  }
  return entry.accessToken
    ? {
        accessToken: entry.accessToken,
        ...(entry.refreshToken ? { refreshToken: entry.refreshToken } : {}),
        ...(entry.expiresAtMs ? { expiresAtMs: entry.expiresAtMs } : {}),
        ...(entry.idToken ? { idToken: entry.idToken } : {}),
        ...(entry.accountId ? { accountId: entry.accountId } : {}),
      }
    : null;
}

export function poolAccountHome(
  paseoHome: string,
  native: "claude" | "codex",
  entryId: string,
): string {
  return path.join(
    resolveHomeFolder(paseoHome, `${native}-accounts`),
    `${POOL_ACCOUNT_PREFIX}${entryId}`,
  );
}

/** Delete the token files of a projected login, keeping the CLI's own session files. */
export function deleteProjectedLogin(paseoHome: string, entryId: string): void {
  for (const [native, file] of [
    ["claude", ".credentials.json"],
    ["codex", "auth.json"],
  ] as const) {
    const home = poolAccountHome(paseoHome, native, entryId);
    writtenLogins.delete(home);
    rmSync(path.join(home, file), { force: true });
  }
}

/**
 * The login each projected home last received, by home. Projection runs every pass, and Codex
 * reloads its app server whenever auth.json changes, failing the turn in flight ("application
 * network permission was revoked"). So a home is written only when its login changes or its
 * file is gone; `last_refresh` then marks a real change.
 */
const writtenLogins = new Map<string, string>();

function loginFingerprint(native: "claude" | "codex", credential: ResolvedCredential): string {
  return JSON.stringify([
    native,
    credential.accessToken,
    credential.expiresAtMs ?? null,
    credential.idToken ?? null,
    credential.accountId ?? null,
  ]);
}

/**
 * A borrowed sign-in that cannot be read right now. Its connection and account folder (the chat's
 * session files included) stay as they are until it can be read or is really gone.
 */
function isUnreadableLogin(deps: ProjectionDeps, entry: PooledCredential): boolean {
  if (entry.source !== "claude_code") return false;
  const adopt = deps.pool.adoptsExternalLogins();
  return readClaudeCodeLogin({ ...deps, adopt }).status === "unreadable";
}

function writeNativeLogin(
  native: "claude" | "codex",
  home: string,
  credential: ResolvedCredential,
  now: number,
): void {
  const fingerprint = loginFingerprint(native, credential);
  const loginFile = path.join(home, native === "claude" ? ".credentials.json" : "auth.json");
  if (writtenLogins.get(home) === fingerprint && existsSync(loginFile)) return;
  writeLoginFiles(native, home, credential, now);
  writtenLogins.set(home, fingerprint);
}

function writeLoginFiles(
  native: "claude" | "codex",
  home: string,
  credential: ResolvedCredential,
  now: number,
): void {
  ensurePrivateDirectory(home);
  if (native === "claude") {
    // No refresh token on purpose: only the pool refreshes this grant.
    writePrivateFileAtomicSync(
      path.join(home, ".credentials.json"),
      `${JSON.stringify(
        {
          claudeAiOauth: {
            accessToken: credential.accessToken,
            ...(credential.expiresAtMs ? { expiresAt: credential.expiresAtMs } : {}),
            scopes: ["user:inference", "user:profile"],
          },
        },
        null,
        2,
      )}\n`,
      { keepPrivate: true },
    );
    return;
  }
  writePrivateFileAtomicSync(
    path.join(home, "config.toml"),
    'cli_auth_credentials_store = "file"\n',
    { keepPrivate: true },
  );
  writePrivateFileAtomicSync(
    path.join(home, "auth.json"),
    `${JSON.stringify(
      {
        OPENAI_API_KEY: null,
        tokens: {
          ...(credential.idToken ? { id_token: credential.idToken } : {}),
          access_token: credential.accessToken,
          refresh_token: "",
          ...(credential.accountId ? { account_id: credential.accountId } : {}),
        },
        last_refresh: new Date(now).toISOString(),
      },
      null,
      2,
    )}\n`,
    { keepPrivate: true },
  );
}

/** The saved-key source an API-key entry maps to, by pool provider id. */
function keySourceFor(provider: string) {
  return DIRECT_KEY_SOURCES.find(
    (source) => source.id === provider || source.modelProvider === provider,
  );
}

interface ExistingProfile {
  enabled?: boolean;
  params?: Record<string, unknown>;
}

/**
 * Agent adapters refuse settings they do not know, so a projected profile carries only the
 * markers the host removes before they see it. Anything else the pool needs stays on the entry.
 */

/**
 * A dead entry is switched off. A connection the pool switched off comes back when the entry
 * recovers; one the person switched off stays off.
 */
function projectedEnabled(
  existing: ExistingProfile | undefined,
  entry: PooledCredential,
  initial: boolean,
): boolean {
  if (entry.lastStatus === "dead") return false;
  if (!existing) return initial;
  return entry.heldOff === true || existing.enabled !== false;
}

/** Whether the pool, not the person, is what keeps this connection off. */
function poolHoldsOff(existing: ExistingProfile | undefined, entry: PooledCredential): boolean {
  if (entry.lastStatus !== "dead" || !existing) return false;
  return entry.heldOff === true || existing.enabled !== false;
}

export function projectPool(deps: ProjectionDeps & { now?: () => number }): ProjectionResult {
  const now = deps.now ?? Date.now;
  const result: ProjectionResult = { projected: [], removed: [], skipped: [] };
  const wanted = new Set<string>();
  const profiles = deps.store.get().providers as Record<
    string,
    { enabled?: boolean; label?: string; params?: Record<string, unknown> } | undefined
  >;

  for (const provider of deps.pool.providers()) {
    for (const entry of deps.pool.list(provider)) {
      if (entry.connectionId) continue; // mirrors an existing saved connection
      const credential = resolveCredential(deps.pool, entry, deps);
      if (!credential) {
        if (isUnreadableLogin(deps, entry)) wanted.add(`${POOL_ACCOUNT_PREFIX}${entry.id}`);
        result.skipped.push({ entryId: entry.id, reason: "no-token" });
        continue;
      }

      if (entry.authType === "oauth") {
        const native = NATIVE_FOR_PROVIDER[provider];
        if (!native) {
          result.skipped.push({ entryId: entry.id, reason: "unsupported-provider" });
          continue;
        }
        const id = `${POOL_ACCOUNT_PREFIX}${entry.id}`;
        wanted.add(id);
        const home = poolAccountHome(deps.paseoHome, native, entry.id);
        appliedSecrets.register(credential.accessToken);
        writeNativeLogin(native, home, credential, now());
        const existing = profiles[id];
        const heldOff = poolHoldsOff(existing, entry);
        deps.store.patch({
          providers: {
            [id]: {
              extends: native,
              label: entry.label,
              enabled: projectedEnabled(existing, entry, true),
              params: { ...existing?.params, ambleCliAccount: true },
              env: nativeAccountEnvironment(native, home),
            },
          },
        });
        deps.pool.setHeldOff(provider, entry.id, heldOff);
        result.projected.push(id);
        continue;
      }

      const source = keySourceFor(provider);
      if (!source) {
        result.skipped.push({ entryId: entry.id, reason: "unsupported-provider" });
        continue;
      }
      const id = `${POOL_KEY_PREFIX}${entry.id}`;
      wanted.add(id);
      appliedSecrets.register(credential.accessToken);
      const existing = profiles[id];
      const heldOff = poolHoldsOff(existing, entry);
      deps.store.patch({
        providers: {
          [id]: {
            extends: source.agent,
            label: entry.label,
            // Saved keys stay inactive until verified; an existing choice is kept.
            enabled: projectedEnabled(existing, entry, false),
            params: {
              ...existing?.params,
              ambleDirectKey: true,
              ambleDirectKeyProvider: source.id,
              ambleDirectModelProvider: source.modelProvider,
            },
            env: {
              [source.env]: credential.accessToken,
              ...(source.agent === "pi"
                ? {
                    LYRE_DIRECT_PI_PROVIDER: source.modelProvider,
                    LYRE_DIRECT_PI_KEY_ENV: source.env,
                  }
                : {}),
              ...(source.agent === "opencode"
                ? {
                    LYRE_DIRECT_OPENCODE_PROVIDER: source.modelProvider,
                    LYRE_DIRECT_OPENCODE_KEY_ENV: source.env,
                  }
                : {}),
            },
          },
        },
      });
      deps.pool.setHeldOff(provider, entry.id, heldOff);
      result.projected.push(id);
    }
  }

  // Drop projections whose entry is gone, and the credentials written for them.
  const stale = Object.keys(profiles).filter(
    (id) =>
      (id.startsWith(POOL_ACCOUNT_PREFIX) || id.startsWith(POOL_KEY_PREFIX)) && !wanted.has(id),
  );
  if (stale.length) {
    deps.store.patch({ removeProviders: stale });
    for (const id of stale) {
      for (const native of ["claude", "codex"] as const) {
        const home = path.join(resolveHomeFolder(deps.paseoHome, `${native}-accounts`), id);
        if (id.startsWith(POOL_ACCOUNT_PREFIX) && existsSync(home))
          rmSync(home, { recursive: true, force: true });
      }
      result.removed.push(id);
    }
  }
  return result;
}
