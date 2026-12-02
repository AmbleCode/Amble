// Amble: resolves a saved sign-in account's usage reference without a loaded chat.
import { isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { UsageScope } from "@getpaseo/plugin/server/usage";
import { z } from "zod";

type SessionScope = Extract<UsageScope, { kind: "session" }>;

export interface ScopedUsageAccount {
  key: string;
  label?: string;
  harness?: string;
  provider?: string;
  input: unknown;
}

interface ScopedUsageSource {
  discover(scope: UsageScope): Promise<unknown>;
}

const accountsSchema = z.array(
  z.object({
    key: z.string().regex(/^[A-Za-z0-9._-]{1,128}$/),
    label: z.string().optional(),
    harness: z.string().min(1).optional(),
    provider: z.string().min(1).optional(),
    input: z.json(),
  }),
);

function directory(value: unknown): string | null {
  return typeof value === "string" && value.trim() && isAbsolute(value) ? value : null;
}

/**
 * The session scope a CLI sign-in reference describes: the account's own config directory
 * and nothing else. No other variable is inherited, so an API key or gateway in the host
 * environment can never attach a subscription's quota to this reference.
 */
export function usageReferenceScope(sourceId: string, input: unknown): SessionScope | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const fields = input as Record<string, unknown>;
  if (sourceId === "claude" && Object.keys(fields).length === 1) {
    const configDir = directory(fields.configDir ?? fields.claudeConfigDir);
    return configDir
      ? { kind: "session", provider: "claude", env: { CLAUDE_CONFIG_DIR: configDir } }
      : null;
  }
  if (sourceId === "codex" && Object.keys(fields).length === 1) {
    const codexHome = directory(fields.codexHome);
    return codexHome
      ? { kind: "session", provider: "codex", env: { CODEX_HOME: codexHome } }
      : null;
  }
  return null;
}

/**
 * Asks the source's own session discovery for the one login at this scope. Returns null
 * when no login is stored there (missing credentials) or the answer is ambiguous.
 */
export async function discoverScopedUsageAccount(
  source: ScopedUsageSource,
  scope: SessionScope,
): Promise<ScopedUsageAccount | null> {
  const accounts = accountsSchema.parse(await source.discover(scope));
  return accounts.length === 1 ? accounts[0]! : null;
}

/** Whether a rediscovered login still names the same account through the same locator. */
export function sameScopedAccount(
  previous: { accountKey: string; input: unknown },
  current: ScopedUsageAccount | null,
): boolean {
  return current?.key === previous.accountKey && isDeepStrictEqual(current.input, previous.input);
}
