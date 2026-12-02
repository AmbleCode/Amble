import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { DIRECT_KEY_SOURCES } from "@getpaseo/protocol/direct-key-sources";
import {
  isNativeAccountProvider,
  NATIVE_ACCOUNT_LABELS,
} from "@getpaseo/protocol/native-cli-accounts";

/**
 * An account or key whose agent program is not installed on the selected computer. Signing in
 * works without the program, but nothing can run on the account until it is installed, so no
 * surface may call such an account Ready. Missing data (an older host, a snapshot still loading)
 * is never read as "not installed".
 */
export interface MissingAgent {
  /** The agent provider id whose setup explains how to install it, such as `claude`. */
  agent: string;
  /** The program's name, such as `Claude Code`. */
  name: string;
}

/** The program a person installs, where its name differs from the agent's. */
const PROGRAM_NAMES: Readonly<Record<string, string>> = { claude: "Claude Code", codex: "Codex" };

/** The agent an in-app sign-in runs on, by pool provider. */
const AGENT_FOR_POOL_PROVIDER: Readonly<Record<string, string>> = {
  anthropic: "claude",
  "openai-codex": "codex",
};

function agentName(agent: string, entries: readonly ProviderSnapshotEntry[]): string {
  return (
    PROGRAM_NAMES[agent] ??
    entries.find((entry) => entry.provider === agent)?.label ??
    (isNativeAccountProvider(agent) ? NATIVE_ACCOUNT_LABELS[agent] : agent)
  );
}

/** The agent a saved account or key launches, from its snapshot entry. */
function agentOf(entry: ProviderSnapshotEntry): string | undefined {
  if (entry.cliAccountSource) return entry.cliAccountSource;
  if (entry.directKeySource)
    return DIRECT_KEY_SOURCES.find((source) => source.id === entry.directKeySource)?.agent;
  return undefined;
}

/** The missing agent behind a saved connection (its id is the provider id in the snapshot). */
export function missingAgentForConnection(
  connectionId: string,
  entries: readonly ProviderSnapshotEntry[] | undefined,
): MissingAgent | undefined {
  const entry = entries?.find((item) => item.provider === connectionId);
  if (!entries || entry?.notInstalled !== true) return undefined;
  const agent = agentOf(entry);
  if (!agent) return undefined;
  return { agent, name: agentName(agent, entries) };
}

/** The missing agent an in-app sign-in for `poolProvider` would need. */
export function missingAgentForSignIn(
  poolProvider: string,
  entries: readonly ProviderSnapshotEntry[] | undefined,
): MissingAgent | undefined {
  const agent = AGENT_FOR_POOL_PROVIDER[poolProvider];
  const base = agent ? entries?.find((item) => item.provider === agent) : undefined;
  if (!entries || !agent || base?.notInstalled !== true) return undefined;
  return { agent, name: agentName(agent, entries) };
}

/**
 * Whether a not-installed snapshot entry stays in the Providers list: a saved account or key, or
 * the agent one of them runs on. Other missing agents stay in the install catalog.
 */
export function keepsMissingAgentRow(
  entry: ProviderSnapshotEntry,
  entries: readonly ProviderSnapshotEntry[],
): boolean {
  if (entry.notInstalled !== true) return false;
  if (agentOf(entry)) return true;
  return entries.some(
    (other) => other.provider !== entry.provider && agentOf(other) === entry.provider,
  );
}
