import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";

/** Pure presentation rules for the credential pool list. No React, no i18n runtime. */

const PROVIDER_TITLES: Record<string, string> = {
  anthropic: "Claude",
  "openai-codex": "Codex",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  google: "Google",
  deepseek: "DeepSeek",
  xai: "xAI",
  opencode: "OpenCode",
  "opencode-zen": "OpenCode Zen",
  "opencode-go": "OpenCode Go",
  copilot: "GitHub Copilot",
  omp: "OMP",
  pi: "Pi",
};

const GROUP_ORDER = ["anthropic", "openai-codex"] as const;

export function providerTitle(provider: string): string {
  // A provider known by its key source has a display name, not just an id to title-case.
  const known = PROVIDER_TITLES[provider] ?? directKeySource(provider)?.label;
  if (known) return known;
  const words = provider.split(/[-_\s]+/).filter(Boolean);
  if (words.length === 0) return provider;
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(" ");
}

export interface PoolProviderGroup {
  provider: string;
  title: string;
  entries: PoolEntrySummary[];
}

/** Claude and Codex first, then the rest by title. Rows keep the server's priority order. */
export function groupEntries(entries: readonly PoolEntrySummary[]): PoolProviderGroup[] {
  const byProvider = new Map<string, PoolEntrySummary[]>();
  for (const entry of entries) {
    const list = byProvider.get(entry.provider) ?? [];
    list.push(entry);
    byProvider.set(entry.provider, list);
  }
  const groups = [...byProvider.entries()].map(([provider, list]) => ({
    provider,
    title: providerTitle(provider),
    // Stable sort: equal priorities keep the order the server sent.
    entries: list
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) => a.entry.priority - b.entry.priority || a.index - b.index)
      .map(({ entry }) => entry),
  }));
  const rank = (provider: string): number => {
    const index = (GROUP_ORDER as readonly string[]).indexOf(provider);
    return index === -1 ? GROUP_ORDER.length : index;
  };
  return groups.sort(
    (a, b) => rank(a.provider) - rank(b.provider) || a.title.localeCompare(b.title),
  );
}

export type SourceNoteKey = "environment" | "claudeCode" | "codexCli";

export function sourceNote(entry: Pick<PoolEntrySummary, "source">): SourceNoteKey | null {
  if (entry.source.startsWith("env:")) return "environment";
  if (entry.source === "claude_code") return "claudeCode";
  if (entry.source === "device_code") return "codexCli";
  return null;
}

export type PoolStatusView =
  | { kind: "ready"; paused: boolean }
  | { kind: "cooling"; until: number | null; paused: boolean }
  | { kind: "needsSignIn"; reason: string | null; paused: boolean };

export function statusView(entry: PoolEntrySummary): PoolStatusView {
  const paused = (entry.benchedModels?.length ?? 0) > 0;
  if (entry.status === "dead") {
    return { kind: "needsSignIn", reason: entry.lastErrorReason ?? null, paused };
  }
  if (entry.status === "exhausted") {
    return { kind: "cooling", until: entry.exhaustedUntil ?? null, paused };
  }
  return { kind: "ready", paused };
}

/** Known failure codes get a translated name; anything else is shown as the raw code. */
export function reasonTranslationKey(reason: string): "rate" | "billing" | "signIn" | null {
  if (reason === "rate" || reason === "billing") return reason;
  if (reason === "terminal-authentication") return "signIn";
  return null;
}

export function canReset(entry: PoolEntrySummary): boolean {
  return entry.status !== "ok" || (entry.benchedModels?.length ?? 0) > 0;
}

export function canRefresh(entry: PoolEntrySummary): boolean {
  return entry.authType === "oauth";
}

/** `position` for a `move` request, or null when the row is already at that end. */
export function moveTarget(index: number, count: number, direction: "up" | "down"): number | null {
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= count) return null;
  return target;
}

/** "3:05 PM" today, otherwise with a short date. Locale and clock are injectable for tests. */
export function formatCooldownTime(
  until: number,
  now: number = Date.now(),
  locale?: string,
): string {
  const date = new Date(until);
  const time = date.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  if (date.toDateString() === new Date(now).toDateString()) return time;
  const day = date.toLocaleDateString(locale, { month: "short", day: "numeric" });
  return `${day}, ${time}`;
}

export function duplicateLabel(
  entry: PoolEntrySummary,
  all: readonly PoolEntrySummary[],
): string | null {
  if (!entry.duplicateOf) return null;
  return all.find((other) => other.id === entry.duplicateOf)?.label ?? entry.duplicateOf;
}

/** Entries present in `after` that were not in `before`. */
export function newEntries(
  before: readonly PoolEntrySummary[],
  after: readonly PoolEntrySummary[],
): PoolEntrySummary[] {
  const known = new Set(before.map((entry) => entry.id));
  return after.filter((entry) => !known.has(entry.id));
}

/** A name for a new entry when the person leaves it blank. */
export function defaultLabel(provider: string, existing: readonly PoolEntrySummary[]): string {
  const count = existing.filter((entry) => entry.provider === provider).length;
  return `${providerTitle(provider)} ${count + 1}`;
}

/**
 * A saved Claude or Codex login that "Sign in again" replaces with a provider copy: one the person
 * signed in, not a copy already, and not a login another tool or the environment lends.
 */
export function canReplaceSignIn(entry: PoolEntrySummary): boolean {
  return (
    entry.authType === "oauth" &&
    entry.source === "manual:oauth" &&
    (entry.provider === "anthropic" || entry.provider === "openai-codex") &&
    !entry.connection?.providerCopy
  );
}

/** What removing a row deletes, as the confirmation says it. */
export function removalMessageKey(entry: PoolEntrySummary): string {
  const connection = entry.connection;
  if (connection?.providerCopy)
    return connection.ownsSignInFolder
      ? "credentialPool.remove.copyMessage"
      : "credentialPool.remove.cliMessage";
  // A CLI's own sign-in stays on the computer; the others are deleted with the entry.
  return connection?.cliSignIn
    ? "credentialPool.remove.cliMessage"
    : "credentialPool.remove.message";
}
