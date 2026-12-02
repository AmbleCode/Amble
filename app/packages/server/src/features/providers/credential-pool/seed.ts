import {
  readClaudeCodeLogin,
  readCodexCliTokens,
  type ExternalEnv,
} from "./external-credentials.js";
import { codexAccountFingerprint, labelFromToken } from "./oauth.js";
import type { CredentialPool } from "./pool.js";

/**
 * Pool seeding and pruning of stale seeded sources. Portions Copyright (c) 2025 Nous Research
 * (MIT). Run it when the host opens the pool or the person asks.
 *
 *   - `claude_code`: Claude Code's shared login, borrowed. The pool keeps metadata only and reads
 *     the token from `~/.claude/.credentials.json` on demand. Needs `adoptExternalLogins`.
 *   - `device_code` (Codex CLI): tokens copied from `~/.codex/auth.json` when unexpired and
 *     refreshable. Needs `adoptExternalLogins`.
 *   - `env:*`: `KEY`, `KEY_2`, `KEY_3`, ... up to the first gap. Borrowed.
 *   - A seeded entry whose source is gone is pruned; one whose source cannot be read stays.
 *     Manual entries never are.
 */
export const ENV_KEY_PROVIDERS: Readonly<Record<string, string>> = {
  ANTHROPIC_API_KEY: "anthropic",
  OPENAI_API_KEY: "openai",
  OPENROUTER_API_KEY: "openrouter",
  GEMINI_API_KEY: "gemini",
  GOOGLE_API_KEY: "gemini",
  DEEPSEEK_API_KEY: "deepseek",
  XAI_API_KEY: "xai",
  MISTRAL_API_KEY: "mistral",
  GROQ_API_KEY: "groq",
};

/** Numbered env siblings (`KEY`, `KEY_2`, `KEY_3`, ...) up to the first gap. */
export function numberedEnvKeys(
  variable: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Array<{ variable: string; value: string }> {
  const keys: Array<{ variable: string; value: string }> = [];
  const first = env[variable]?.trim();
  if (first) keys.push({ variable, value: first });
  for (let index = 2; index < 100; index += 1) {
    const name = `${variable}_${index}`;
    const value = env[name]?.trim();
    if (!value) break;
    keys.push({ variable: name, value });
  }
  return keys;
}

export interface SeedResult {
  added: string[];
  pruned: string[];
  /** An env key now enables spend for this provider. */
  envIngestionWarnings: string[];
}

export function seedPool(pool: CredentialPool, options: ExternalEnv = {}): SeedResult {
  const result: SeedResult = { added: [], pruned: [], envIngestionWarnings: [] };
  const adopt = pool.adoptsExternalLogins();
  const env = options.env ?? process.env;

  const prune = (provider: string, source: string): void => {
    const entry = pool.findBySource(provider, source);
    if (!entry) return;
    pool.removeEntry(provider, entry.id);
    // A vanished source is not an owner decision, so it must be able to seed again.
    pool.clearSuppression(provider, source);
    result.pruned.push(entry.id);
  };

  // Claude Code's shared login (borrowed).
  const login = readClaudeCodeLogin({ ...options, adopt });
  if (login.status === "missing") prune("anthropic", "claude_code");
  else if (
    login.status === "found" &&
    !pool.findBySource("anthropic", "claude_code") &&
    !pool.isSourceSuppressed("anthropic", "claude_code")
  ) {
    const claude = login.credentials;
    const { entry } = pool.addEntry({
      provider: "anthropic",
      label: labelFromToken(claude.accessToken) ?? "Claude Code login",
      authType: "oauth",
      source: "claude_code",
      accessToken: claude.accessToken,
      ...(claude.refreshToken ? { refreshToken: claude.refreshToken } : {}),
      ...(claude.expiresAt ? { expiresAtMs: claude.expiresAt } : {}),
    });
    result.added.push(entry.id);
  }

  // Codex CLI login (copied into the pool, as the `device_code` singleton).
  const codex = readCodexCliTokens({ ...options, adopt });
  if (codex) {
    const fingerprint = codexAccountFingerprint(codex);
    const known = pool
      .list("openai-codex")
      .some((entry) => fingerprint && entry.accountFingerprint === fingerprint);
    if (!known && !pool.isSourceSuppressed("openai-codex", "device_code")) {
      const { entry } = pool.addEntry({
        provider: "openai-codex",
        label: labelFromToken(codex.idToken ?? codex.accessToken) ?? "Codex CLI login",
        authType: "oauth",
        source: "device_code",
        accessToken: codex.accessToken,
        refreshToken: codex.refreshToken,
        ...(codex.idToken ? { idToken: codex.idToken } : {}),
        ...(codex.accountId ? { accountId: codex.accountId } : {}),
        ...(fingerprint ? { accountFingerprint: fingerprint } : {}),
      });
      result.added.push(entry.id);
    }
  }

  // Environment keys (borrowed). These are seeded without the adoption switch and warned about once.
  for (const [variable, provider] of Object.entries(ENV_KEY_PROVIDERS)) {
    const live = numberedEnvKeys(variable, env);
    const liveSources = new Set(live.map((key) => `env:${key.variable}`));
    for (const entry of pool.list(provider))
      if (entry.source.startsWith(`env:${variable}`) && !liveSources.has(entry.source))
        prune(provider, entry.source);
    for (const key of live) {
      const source = `env:${key.variable}`;
      if (pool.findBySource(provider, source) || pool.isSourceSuppressed(provider, source))
        continue;
      const { entry } = pool.addEntry({
        provider,
        label: key.variable,
        authType: "api_key",
        source,
        accessToken: key.value,
      });
      result.added.push(entry.id);
      if (!result.envIngestionWarnings.includes(provider))
        result.envIngestionWarnings.push(provider);
    }
  }
  return result;
}
