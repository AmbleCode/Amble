import { existsSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { codexAccountFingerprint } from "./oauth.js";
import type { CredentialPool } from "./pool.js";
import { POOL_STRATEGIES, type PoolStrategy } from "./types.js";

/**
 * Import from Hermes's store: `credential_pool` in `~/.hermes/auth.json` and
 * `credential_pool_strategies` in `~/.hermes/config.yaml`. Same schema, so rows copy straight
 * across with their tokens, priorities and labels. Amble never writes to Hermes's files.
 *
 * Borrowed rows (`env:*`, `claude_code`) are not imported: they are re-seeded from their owners.
 */
const MAX_BYTES = 5 * 1024 * 1024;

const Row = z
  .object({
    id: z.string().optional(),
    auth_type: z.string().optional(),
    label: z.string().optional(),
    priority: z.number().optional(),
    source: z.string().optional(),
    access_token: z.string().optional(),
    refresh_token: z.string().optional(),
    id_token: z.string().optional(),
    account_id: z.string().optional(),
    expires_at_ms: z.number().optional(),
    base_url: z.string().optional(),
  })
  .passthrough();
const AuthFile = z.object({ credential_pool: z.record(z.string(), z.array(Row)).optional() });

export interface HermesImportRow {
  provider: string;
  label: string;
  priority: number;
  authType: "api_key" | "oauth";
  source: string;
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  accountId?: string;
  expiresAtMs?: number;
  baseUrl?: string;
}

export interface HermesImportPreview {
  rows: HermesImportRow[];
  strategies: Record<string, PoolStrategy>;
  /** Borrowed rows left for their own owner to seed again. */
  skippedBorrowed: number;
}

export interface HermesImportResult {
  added: number;
  skippedDuplicates: number;
  strategies: number;
}

export function hermesHome(
  env: Readonly<Record<string, string | undefined>> = process.env,
  homeDir: string = os.homedir(),
): string {
  return env.HERMES_HOME?.trim() || path.join(homeDir, ".hermes");
}

/** `credential_pool_strategies:` is a flat mapping, so a small reader covers it. */
function readStrategies(file: string): Record<string, PoolStrategy> {
  if (!existsSync(file)) return {};
  try {
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    const strategies: Record<string, PoolStrategy> = {};
    let inBlock = false;
    for (const line of lines) {
      if (/^credential_pool_strategies\s*:\s*$/.test(line)) {
        inBlock = true;
        continue;
      }
      if (!inBlock) continue;
      const match = /^\s+([A-Za-z0-9_.:-]+)\s*:\s*["']?([a-z_]+)["']?\s*(?:#.*)?$/.exec(line);
      if (!match) {
        if (/^\S/.test(line)) break;
        continue;
      }
      if ((POOL_STRATEGIES as readonly string[]).includes(match[2]))
        strategies[match[1]] = match[2] as PoolStrategy;
    }
    return strategies;
  } catch {
    return {};
  }
}

export function previewHermesImport(home: string = hermesHome()): HermesImportPreview | null {
  const authFile = path.join(home, "auth.json");
  if (!existsSync(authFile)) return null;
  const stats = statSync(authFile);
  if (!stats.isFile() || stats.size > MAX_BYTES) return null;
  let parsed: z.infer<typeof AuthFile>;
  try {
    const result = AuthFile.safeParse(JSON.parse(readFileSync(authFile, "utf8")));
    if (!result.success) return null;
    parsed = result.data;
  } catch {
    return null;
  }
  const rows: HermesImportRow[] = [];
  let skippedBorrowed = 0;
  for (const [provider, list] of Object.entries(parsed.credential_pool ?? {})) {
    list.forEach((row, index) => {
      const source = row.source ?? "manual";
      const token = row.access_token?.trim();
      if (!token) return;
      if (source.startsWith("env:") || source === "claude_code") {
        skippedBorrowed += 1;
        return;
      }
      const authType = row.auth_type === "oauth" ? "oauth" : "api_key";
      rows.push({
        provider,
        label: row.label?.trim() || `${provider} ${index + 1}`,
        priority: row.priority ?? index,
        authType,
        // Hermes's own PKCE login becomes an ordinary manual OAuth row here.
        source: source === "hermes_pkce" ? "manual:oauth" : source,
        accessToken: token,
        ...(row.refresh_token?.trim() ? { refreshToken: row.refresh_token.trim() } : {}),
        ...(row.id_token?.trim() ? { idToken: row.id_token.trim() } : {}),
        ...(row.account_id?.trim() ? { accountId: row.account_id.trim() } : {}),
        ...(row.expires_at_ms ? { expiresAtMs: row.expires_at_ms } : {}),
        ...(row.base_url?.trim() ? { baseUrl: row.base_url.trim() } : {}),
      });
    });
  }
  rows.sort((a, b) => a.provider.localeCompare(b.provider) || a.priority - b.priority);
  return { rows, strategies: readStrategies(path.join(home, "config.yaml")), skippedBorrowed };
}

/** Apply a preview to the pool. A row whose token or account is already present is skipped. */
export function importHermesPool(
  pool: CredentialPool,
  preview: HermesImportPreview,
): HermesImportResult {
  const result: HermesImportResult = { added: 0, skippedDuplicates: 0, strategies: 0 };
  for (const row of preview.rows) {
    const fingerprint =
      row.provider === "openai-codex"
        ? codexAccountFingerprint({ accessToken: row.accessToken })
        : undefined;
    const duplicate = pool
      .list(row.provider)
      .some(
        (entry) =>
          entry.accessToken === row.accessToken ||
          (fingerprint !== undefined && entry.accountFingerprint === fingerprint),
      );
    if (duplicate) {
      result.skippedDuplicates += 1;
      continue;
    }
    pool.addEntry({
      provider: row.provider,
      label: row.label,
      authType: row.authType,
      source: row.source,
      accessToken: row.accessToken,
      ...(row.refreshToken ? { refreshToken: row.refreshToken } : {}),
      ...(row.idToken ? { idToken: row.idToken } : {}),
      ...(row.accountId ? { accountId: row.accountId } : {}),
      ...(row.expiresAtMs ? { expiresAtMs: row.expiresAtMs } : {}),
      ...(row.baseUrl ? { baseUrl: row.baseUrl } : {}),
      ...(fingerprint ? { accountFingerprint: fingerprint } : {}),
    });
    result.added += 1;
  }
  for (const [provider, strategy] of Object.entries(preview.strategies)) {
    pool.setStrategy(provider, strategy);
    result.strategies += 1;
  }
  return result;
}
