import type {
  MutableDaemonConfig,
  UsageProblem,
  UsageReportEntry,
} from "@getpaseo/protocol/messages";
import type { ProviderKeyEntry } from "@getpaseo/protocol/provider-keys";
import { directKeySource } from "@getpaseo/protocol/direct-key-sources";
import type { UsageReference } from "../../../server/agent/agent-sdk-types.js";
import { DirectProviderKeys } from "./store.js";
import { ProviderConnections } from "./accounts.js";

interface UsageRuntime {
  resolveUsageReference(reference: UsageReference): Promise<string | null>;
  listUsageReports(options: {
    reportIds: string[];
    forceRefresh?: boolean;
  }): Promise<UsageReportEntry[]>;
}

// Only exact-account inputs supported by the existing usage source are allowed.
// In particular, an API key must never inherit the default CLI subscription quota.
function referenceFor(entry: ProviderKeyEntry, env: Record<string, string>): UsageReference | null {
  if (!entry.enabled) return null;
  if (entry.kind === "cli-account") {
    if (
      entry.provider === "codex" &&
      env.CODEX_HOME &&
      !env.OPENAI_API_KEY?.trim() &&
      !env.OPENAI_BASE_URL
    )
      return { source: "codex", input: { codexHome: env.CODEX_HOME } };
    if (
      entry.provider === "claude" &&
      env.CLAUDE_CONFIG_DIR &&
      !env.ANTHROPIC_API_KEY?.trim() &&
      !env.ANTHROPIC_AUTH_TOKEN?.trim() &&
      !env.ANTHROPIC_BASE_URL
    )
      return { source: "claude", input: { configDir: env.CLAUDE_CONFIG_DIR } };
    return null;
  }
  if (entry.provider === "opencode-go" && env.OPENCODE_API_KEY)
    return { source: "opencode-go", input: { apiKey: env.OPENCODE_API_KEY } };
  return null;
}

function enabledReason(entry: ProviderKeyEntry, env: Record<string, string>): string {
  const label = directKeySource(entry.provider)?.label ?? entry.provider;
  if (entry.kind !== "cli-account" && entry.provider === "opencode-go") {
    return env.OPENCODE_API_KEY
      ? "Amble could not match this key to an OpenCode Go account. Refresh, or re-enter the key in AI & agents."
      : "No API key is saved for this connection. Re-enter it in AI & agents.";
  }
  if (entry.kind === "cli-account") {
    return "Amble could not find this account's sign-in. Sign in again in AI & agents.";
  }
  return `${label} does not report usage for API keys. Check its usage dashboard.`;
}

function unavailable(entry: ProviderKeyEntry, env: Record<string, string> = {}): UsageReportEntry {
  const connection = entry.kind === "cli-account" ? "Sign-in account" : "API key";
  return {
    id: `saved-connection:${entry.id}`,
    sourceId: entry.provider,
    sourceLabel: directKeySource(entry.provider)?.label ?? entry.provider,
    account: { label: entry.name },
    fetchedAt: new Date().toISOString(),
    report: {
      status: "unavailable",
      problem: {
        kind: "no_quota",
        detail: entry.enabled
          ? `${connection}. Enabled. ${enabledReason(entry, env)}`
          : `${connection}. Disabled. Usage checks are paused for this disabled connection.`,
      },
    },
  };
}

function nameSavedReport(
  report: UsageReportEntry,
  entries: readonly ProviderKeyEntry[],
): UsageReportEntry {
  const names = [
    ...new Set(
      [report.account.label, ...entries.map((entry) => entry.name)].filter((name): name is string =>
        Boolean(name),
      ),
    ),
  ];
  const account = { ...report.account, label: names.join(" · ") };
  if (report.report.status === "error") {
    return {
      ...report,
      account,
      report: {
        status: "error",
        error:
          "Unable to load usage for this account. Check its connection in AI & agents, then refresh.",
      },
    };
  }
  if (report.report.status === "unavailable") {
    if (report.id.startsWith("saved-connection:")) return { ...report, account };
    const problem = report.report.problem;
    // Structured provider failures can include private refresh commands or diagnostics.
    // Retain their public category while keeping recovery copy host-owned.
    let publicProblem: UsageProblem;
    if (problem.kind === "expired") {
      publicProblem = { kind: "expired", expiresAt: problem.expiresAt };
    } else if (problem.kind === "rejected") {
      publicProblem = { kind: "rejected", status: problem.status };
    } else if (
      problem.kind === "no_quota" &&
      report.sourceId === "claude" &&
      problem.detail.startsWith("Claude sign-in expired ")
    ) {
      // First-party Claude copy with no command or credential detail.
      publicProblem = problem;
    } else if (
      problem.kind === "no_quota" &&
      report.sourceId === "opencode-go" &&
      problem.detail.startsWith("OpenCode Go ")
    ) {
      // First-party copy authored by the usage source; it carries no key or diagnostics.
      publicProblem = problem;
    } else {
      publicProblem = {
        kind: "no_quota",
        detail: "Usage is not reported for this connection. Check the provider's usage dashboard.",
      };
    }
    return {
      ...report,
      account,
      report: {
        status: "unavailable",
        problem: publicProblem,
      },
    };
  }
  if (report.report.status === "not_fetched") return { ...report, account };
  return {
    ...report,
    account,
    report: {
      ...report.report,
      details: [
        ...(report.report.details ?? []),
        ...entries.map((entry) => ({
          id: `connection-${entry.id}`,
          label: "Saved connection",
          value: entry.name,
        })),
      ],
    },
  };
}

/** Enumerates saved connections without starting an agent or returning credentials. */
export async function listSavedConnectionUsage(input: {
  config: MutableDaemonConfig;
  paseoHome: string;
  runtime: UsageRuntime;
  forceRefresh?: boolean;
  reportIds?: string[];
  existingReports?: UsageReportEntry[];
}): Promise<UsageReportEntry[]> {
  const store = { get: () => input.config, patch: () => input.config };
  const entries: ProviderKeyEntry[] = [
    ...new DirectProviderKeys(store).list(),
    ...new ProviderConnections(store, input.paseoHome).execute({
      operation: "list-accounts",
      catalogVersion: 3,
    }).entries,
  ];
  const reports = await Promise.all(
    entries.map(async (entry) => {
      const env = (input.config.providers[entry.id]?.env ?? {}) as Record<string, string>;
      const fallback = unavailable(entry, env);
      const reference = referenceFor(entry, env);
      const id = reference ? await input.runtime.resolveUsageReference(reference) : null;
      if (input.reportIds && !input.reportIds.includes(id ?? fallback.id)) return null;
      if (!id) return { entry, report: fallback };
      const existing = input.existingReports?.find((report) => report.id === id);
      const [report] = existing
        ? [existing]
        : await input.runtime.listUsageReports({
            reportIds: [id],
            forceRefresh: input.forceRefresh,
          });
      return { entry, report: report ?? fallback };
    }),
  );
  const unique = new Map<
    string,
    { report: UsageReportEntry; entries: Map<string, ProviderKeyEntry> }
  >();
  for (const result of reports) {
    if (!result) continue;
    const previous = unique.get(result.report.id);
    const names = previous?.entries ?? new Map<string, ProviderKeyEntry>();
    names.set(result.entry.id, result.entry);
    unique.set(result.report.id, { report: result.report, entries: names });
  }
  return [...unique.values()].map(({ report, entries: savedEntries }) =>
    nameSavedReport(report, [...savedEntries.values()]),
  );
}
