import path from "node:path";
import {
  CLAUDE_LOGIN_DIAGNOSTIC_CODES,
  type ClaudeLoginDiagnosticCode,
} from "@getpaseo/protocol/errors";
import { withClaudeCodeRefreshLock, withClaudeCodeWriteLock } from "./claude-code-lock.js";
import {
  claudeCodeConfigDir,
  claudeCodeCredentialsPath,
  isClaudeCodeTokenValid,
  readClaudeCodeFile,
  readClaudeCodeLogin,
  writeClaudeCodeCredentials,
  type ExternalEnv,
} from "./external-credentials.js";
import { withFileLock } from "./file-lock.js";
import {
  OAuthRefreshError,
  refreshAnthropicOAuth,
  refreshCodexOAuth,
  type FetchLike,
  type RefreshedTokens,
} from "./oauth.js";
import { POOL_FILE_NAME, type CredentialPool } from "./pool.js";

/**
 * Refresh one pooled OAuth credential. Portions Copyright (c) 2025 Nous Research (MIT).
 *
 * Refresh tokens are single use. Read, decision, POST and write-back share one cross-process lock,
 * and a waiter that finds a peer already rotated the pair adopts it instead of replaying the
 * consumed token.
 */
export type RefreshOutcome =
  | { kind: "refreshed"; accessToken: string }
  /** A peer (Claude Code itself, or another Amble process) rotated first; its token was adopted. */
  | { kind: "adopted"; accessToken: string }
  /** Terminal grant: the entry is `dead` and needs a new sign-in. */
  | { kind: "dead" }
  /** Temporary failure: the entry is benched and the grant is intact. */
  | { kind: "benched" }
  | { kind: "unavailable"; reason: string };

export interface RefreshDeps extends ExternalEnv {
  fetch: FetchLike;
  now?: () => number;
  /** Directory holding the pool file; the lock for an entry's own tokens is keyed to it. */
  home: string;
  lockTimeoutMs?: number;
  /** How often Claude Code's locks are touched while held. */
  lockUpdateMs?: number;
  /**
   * The access token that just failed. A borrowed Claude Code row stores no token, so this is what
   * tells "Claude Code already refreshed" apart from "the same stale token".
   */
  failedAccessToken?: string;
  /** Told when Claude Code's sign-in cannot be read or saved. */
  report?: (code: ClaudeLoginDiagnosticCode) => void;
}

const BENCH_TRANSIENT_MS = 5 * 60_000;
/** Losing rotated tokens signs the person out, so they are written even past this wait. */
const CLAUDE_CODE_WRITE_WAIT_MS = 20_000;

/** A rotation the token endpoint has answered but Claude Code's file does not hold yet. */
interface Rotation {
  spentRefreshToken: string;
  tokens: RefreshedTokens;
}

/**
 * Rotations still to be saved, per pool and credential file. The refresh token they replace is
 * spent, so they are kept until the file takes them or holds a newer sign-in. In memory only: they
 * are lost if the host stops first.
 */
const unsaved = new WeakMap<CredentialPool, Map<string, Rotation>>();

function unsavedFor(pool: CredentialPool): Map<string, Rotation> {
  let rotations = unsaved.get(pool);
  if (!rotations) unsaved.set(pool, (rotations = new Map()));
  return rotations;
}

type SaveOutcome =
  | { kind: "refreshed"; accessToken: string }
  | { kind: "adopted"; accessToken: string }
  | { kind: "signed-out" }
  /** The file cannot be read or written; the rotation is kept. */
  | { kind: "kept" };

/** Save a rotation. Call with Claude Code's refresh locks held; this takes the write lock. */
async function saveRotation(
  pool: CredentialPool,
  rotation: Rotation,
  deps: RefreshDeps,
): Promise<SaveOutcome> {
  const file = claudeCodeCredentialsPath(deps);
  const rotations = unsavedFor(pool);
  rotations.set(file, rotation);
  const settle = (outcome: SaveOutcome): SaveOutcome => {
    rotations.delete(file);
    return outcome;
  };
  const commit = async (): Promise<SaveOutcome> => {
    // The file itself, whatever the adoption switch says by now: this finishes our own refresh.
    const latest = readClaudeCodeFile(deps);
    if (latest.status === "unreadable") return { kind: "kept" };
    // Signed out meanwhile: do not bring the sign-in back.
    if (latest.status === "missing") return settle({ kind: "signed-out" });
    // Signed in again meanwhile: that sign-in is the person's latest; keep it.
    if (latest.credentials.refreshToken !== rotation.spentRefreshToken)
      return settle({ kind: "adopted", accessToken: latest.credentials.accessToken });
    try {
      writeClaudeCodeCredentials(rotation.tokens, deps);
    } catch {
      return { kind: "kept" };
    }
    return settle({ kind: "refreshed", accessToken: rotation.tokens.accessToken });
  };
  const written = await withClaudeCodeWriteLock(
    claudeCodeConfigDir(deps),
    { timeoutMs: CLAUDE_CODE_WRITE_WAIT_MS, updateMs: deps.lockUpdateMs },
    commit,
  );
  const outcome = written.held ? written.value : await commit();
  if (outcome.kind === "kept") deps.report?.(CLAUDE_LOGIN_DIAGNOSTIC_CODES.UNSAVED);
  return outcome;
}

/** Try again to save a rotation an earlier refresh could not. Usually there is none. */
export async function saveUnsavedClaudeCodeLogin(
  pool: CredentialPool,
  deps: RefreshDeps,
): Promise<void> {
  const file = claudeCodeCredentialsPath(deps);
  if (!unsavedFor(pool).has(file)) return;
  await withClaudeCodeRefreshLock(
    claudeCodeConfigDir(deps),
    { timeoutMs: deps.lockTimeoutMs ?? 25_000, updateMs: deps.lockUpdateMs },
    async () => {
      const rotation = unsavedFor(pool).get(file);
      if (rotation) await saveRotation(pool, rotation, deps);
    },
  );
}

export async function refreshPoolEntry(
  pool: CredentialPool,
  provider: string,
  entryId: string,
  deps: RefreshDeps,
): Promise<RefreshOutcome> {
  const entry = pool.get(provider, entryId);
  if (!entry) return { kind: "unavailable", reason: "missing-entry" };
  if (entry.authType !== "oauth") return { kind: "unavailable", reason: "not-oauth" };
  const lockTimeout = deps.lockTimeoutMs ?? 25_000;
  const now = deps.now ?? Date.now;

  const dead = (): RefreshOutcome => {
    pool.markFailure({
      provider,
      id: entryId,
      bench: {
        status: "dead",
        scope: "credential",
        ttlMs: null,
        reason: "terminal-authentication",
      },
    });
    return { kind: "dead" };
  };
  const benched = (ttlMs: number): RefreshOutcome => {
    pool.markFailure({
      provider,
      id: entryId,
      bench: { status: "exhausted", scope: "credential", ttlMs, reason: "authentication" },
    });
    return { kind: "benched" };
  };

  const post = (refreshToken: string): Promise<RefreshedTokens> =>
    provider === "openai-codex"
      ? refreshCodexOAuth(refreshToken, { fetch: deps.fetch, now })
      : refreshAnthropicOAuth(refreshToken, { fetch: deps.fetch, now });

  const handleFailure = (error: unknown): RefreshOutcome => {
    if (error instanceof OAuthRefreshError) {
      if (error.reloginRequired) return dead();
      if (error.quotaExhausted)
        return benched(error.retryAfterSeconds ? error.retryAfterSeconds * 1000 : 60 * 60_000);
    }
    return benched(BENCH_TRANSIENT_MS);
  };

  // The shared Claude Code login: refresh it in place, under Claude Code's own locks, so neither
  // tool spends the single-use refresh token the other already spent.
  if (provider === "anthropic" && entry.source === "claude_code") {
    const save = async (rotation: Rotation): Promise<RefreshOutcome> => {
      const saved = await saveRotation(pool, rotation, deps);
      if (saved.kind === "kept") return benched(BENCH_TRANSIENT_MS);
      if (saved.kind === "signed-out") return { kind: "unavailable", reason: "signed-out" };
      return saved;
    };
    const locked = await withClaudeCodeRefreshLock(
      claudeCodeConfigDir(deps),
      { timeoutMs: lockTimeout, updateMs: deps.lockUpdateMs },
      async (): Promise<RefreshOutcome> => {
        // An earlier rotation comes first: the refresh token still in the file is spent.
        const waiting = unsavedFor(pool).get(claudeCodeCredentialsPath(deps));
        if (waiting) return save(waiting);
        // Read only once the locks are held, so a rotation Claude Code just made is adopted.
        await deps.keychain?.refresh(true);
        const login = readClaudeCodeLogin({ ...deps, adopt: pool.adoptsExternalLogins() });
        if (login.status !== "found") {
          if (login.status === "unreadable")
            deps.report?.(CLAUDE_LOGIN_DIAGNOSTIC_CODES.UNREADABLE);
          const reason = login.status === "missing" ? "no-external-login" : "login-unreadable";
          return { kind: "unavailable", reason };
        }
        const current = login.credentials;
        // Adopt a different token with a real future expiry that Claude Code already refreshed.
        if (
          current.accessToken !== (deps.failedAccessToken ?? entry.accessToken) &&
          current.expiresAt > 0 &&
          isClaudeCodeTokenValid(current, now())
        )
          return { kind: "adopted", accessToken: current.accessToken };
        if (!current.refreshToken) return { kind: "unavailable", reason: "no-refresh-token" };
        let refreshed: RefreshedTokens;
        try {
          refreshed = await post(current.refreshToken);
        } catch (error) {
          return handleFailure(error);
        }
        // The POST spent the old refresh token; saving is the commit.
        return save({ spentRefreshToken: current.refreshToken, tokens: refreshed });
      },
    );
    // Claude Code kept its locks for the whole wait: nothing was sent and nothing is benched.
    return locked.held ? locked.value : { kind: "unavailable", reason: "claude-code-busy" };
  }

  // Tokens the pool holds itself: lock on the pool file so two processes never spend one token.
  const lockTarget = path.join(deps.home, POOL_FILE_NAME);
  const startedWith = entry.refreshToken;
  return withFileLock(lockTarget, lockTimeout, async () => {
    const latest = pool.reload().get(provider, entryId);
    if (!latest?.refreshToken) return { kind: "unavailable", reason: "no-refresh-token" } as const;
    // A peer rotated the pair while this call waited for the lock: adopt it, do not replay.
    if (latest.refreshToken !== startedWith && latest.accessToken)
      return { kind: "adopted", accessToken: latest.accessToken } as const;
    let refreshed: RefreshedTokens;
    try {
      refreshed = await post(latest.refreshToken);
    } catch (error) {
      return handleFailure(error);
    }
    pool.setTokens(provider, entryId, {
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresAtMs: refreshed.expiresAtMs,
      ...(refreshed.idToken ? { idToken: refreshed.idToken } : {}),
    });
    return { kind: "refreshed", accessToken: refreshed.accessToken } as const;
  });
}
