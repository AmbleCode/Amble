// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { observeRequestPhase, type RequestPhase } from "../../request-timings/index.js";
import type { ListUsageReportsOptions } from "../../plugins/usage-sources/index.js";
import type { AgentSession, UsageReference } from "../../agent/agent-sdk-types.js";
import type { UsageResetAvailability, UsageResetOutcome } from "@getpaseo/protocol/usage-resets";
import { UsageResetError } from "../../usage-resets/index.js";
import type pino from "pino";
import { isDeepStrictEqual } from "node:util";
import type { ProviderUsage, UsageReportEntry, UsageReportWire } from "@getpaseo/protocol/messages";
import { toUsageReportWire } from "@getpaseo/protocol/messages";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import { ReadCache } from "../read-cache.js";

/** Saved-connection and legacy usage change slowly; polls inside this window share one read. */
export const USAGE_READ_CACHE_TTL_MS = 30_000;

function resetErrorMessage(code: string): string {
  if (code === "permission_denied") return "Managing this computer is required to redeem resets.";
  if (code === "usage_reset_result_unknown")
    return "The reset result could not be confirmed. Retry the same reset to check its result safely.";
  return "Reset unavailable for this account. Refresh Usage and check Codex sign-in and version on this computer.";
}

interface UsageAgent {
  session: AgentSession | null;
}

export interface UsageSessionOptions {
  markPhase?: (phase: RequestPhase) => void;
  emit(message: SessionOutboundMessage): void;
  canManage?: () => boolean;
  listSavedUsage?: (options: {
    forceRefresh?: boolean;
    reportIds?: string[];
    existingReports: UsageReportEntry[];
  }) => Promise<UsageReportEntry[]>;
  /**
   * Identity of the state saved-connection and legacy usage are derived from (the daemon
   * config object, which is replaced on every change). Without it nothing is cached.
   */
  readToken?: () => unknown;
  listAgents(): UsageAgent[];
  getAgent(agentId: string): UsageAgent | null;
  legacyUsage?: {
    listUsage(options?: {
      forceRefresh?: boolean;
    }): Promise<{ fetchedAt: string; providers: ProviderUsage[] }>;
  };
  runtime?: {
    readUsageReset?(reportId: string): Promise<UsageResetAvailability>;
    consumeUsageReset?(
      reportId: string,
      idempotencyKey: string,
      authorized: () => boolean,
    ): Promise<UsageResetOutcome>;
    listUsageReports(options: ListUsageReportsOptions): Promise<UsageReportEntry[]>;
    resolveUsageReference(reference: UsageReference): Promise<string | null>;
    listLegacyUsage(): Promise<{ fetchedAt: string; providers: ProviderUsage[] }>;
  };
  isEnabled?: () => boolean;
  /**
   * COMPAT(usageNotFetched): whether the peer accepts `not_fetched` in a list response. A peer
   * that does not say so (0.2.3 and earlier) gets `unavailable`, which its strict status enum parses.
   */
  supportsNotFetched?: () => boolean;
  logger: pino.Logger;
}

export class UsageSession {
  private readonly savedUsageCache = new ReadCache<UsageReportEntry[]>(USAGE_READ_CACHE_TTL_MS);
  private readonly legacyUsageCache = new ReadCache<{
    fetchedAt: string;
    providers: ProviderUsage[];
  }>(USAGE_READ_CACHE_TTL_MS);

  constructor(private readonly options: UsageSessionOptions) {}

  /** Call when saved connections or provider sign-ins change so the next read is fresh. */
  invalidateReadCaches(): void {
    this.savedUsageCache.invalidate();
    this.legacyUsageCache.invalidate();
  }

  async handleReset(
    msg: Extract<
      SessionInboundMessage,
      { type: "usage.reset.read.request" | "usage.reset.consume.request" }
    >,
  ): Promise<void> {
    try {
      if (!this.options.canManage?.()) throw new UsageResetError("permission_denied");
      if (msg.type === "usage.reset.read.request") {
        const availability = (await this.options.runtime?.readUsageReset?.(msg.reportId)) ?? {
          status: "unavailable" as const,
          reason: "unsupported" as const,
        };
        if (!this.options.canManage?.()) throw new UsageResetError("permission_denied");
        this.options.emit({
          type: "usage.reset.read.response",
          payload: { requestId: msg.requestId, availability },
        });
      } else {
        if (!this.options.runtime?.consumeUsageReset)
          throw new UsageResetError("usage_reset_unavailable");
        const outcome = await this.options.runtime.consumeUsageReset(
          msg.reportId,
          msg.idempotencyKey,
          () => this.options.canManage?.() === true,
        );
        this.options.emit({
          type: "usage.reset.consume.response",
          payload: { requestId: msg.requestId, outcome },
        });
      }
    } catch (error) {
      // Provider diagnostics may contain host paths or credentials. Only fixed recovery copy crosses the wire.
      const code = error instanceof UsageResetError ? error.code : "usage_reset_unavailable";
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          code,
          error: resetErrorMessage(code),
        },
      });
    }
  }

  async handleListReports(
    msg: Extract<SessionInboundMessage, { type: "usage.list_reports.request" }>,
  ): Promise<void> {
    try {
      if (this.options.isEnabled?.() === false) throw new Error("Usage is off on this host.");
      if (!this.options.runtime) throw new Error("Plugin runtime is unavailable");
      if (msg.agentId !== undefined && msg.reportIds !== undefined)
        throw new Error("agentId and reportIds cannot be combined");
      const sessionScope = this.hasSessionScope(msg.agentId);
      // COMPAT(usageIdentity): legacy provider adapters remain supported through 2027-04-30.
      const scoped =
        msg.agentId !== undefined && !sessionScope
          ? await this.resolveAgentScope(msg.agentId)
          : null;
      // COMPAT(usageIdentity): session-only sources from v0.10.0 remain reachable until 2027-04-02.
      if (
        !msg.reportIds &&
        msg.agentId === undefined &&
        typeof this.options.listAgents === "function" &&
        typeof this.options.runtime.resolveUsageReference === "function"
      ) {
        await this.resolveSessionUsage(this.options.runtime);
      }
      const reportIds = scoped === null ? msg.reportIds : scoped;
      observeRequestPhase(this.options.markPhase, "lookup");
      let reports: UsageReportEntry[];
      try {
        reports = await this.options.runtime.listUsageReports({
          forceRefresh: msg.forceRefresh,
          ...(sessionScope ? { agentId: msg.agentId } : { reportIds }),
          // COMPAT(usageReportStreaming): added in beta.118; retain opt-in through 2027-04-30.
          // Older peers do not recognize this event and still require the final report array.
          ...(msg.stream === true
            ? {
                onReport: (report: UsageReportEntry) =>
                  this.options.emit({
                    type: "usage.list_reports.update",
                    payload: { requestId: msg.requestId, report },
                  }),
              }
            : {}),
        });
      } finally {
        observeRequestPhase(this.options.markPhase, "provider");
      }
      const savedReportIds = sessionScope ? reports.map((entry) => entry.id) : reportIds;
      const merged = await this.mergeSavedUsage(msg.forceRefresh, savedReportIds, reports);
      observeRequestPhase(this.options.markPhase, "saved_usage");
      const responseScope = sessionScope ? reports.map((entry) => entry.id) : scoped;
      const scopedReports =
        responseScope === null ? merged : merged.filter((e) => responseScope.includes(e.id));
      this.options.emit({
        type: "usage.list_reports.response",
        payload: {
          requestId: msg.requestId,
          reports: scopedReports.map((entry) =>
            Object.assign({}, entry, {
              report: this.reportForPeer(toUsageReportWire(entry.report)),
            }),
          ),
        },
      });
      observeRequestPhase(this.options.markPhase, "serialize");
    } catch (error) {
      this.emitError(msg, error, "usage_list_reports_failed");
      observeRequestPhase(this.options.markPhase, "serialize");
    }
  }

  private reportForPeer(report: UsageReportWire): UsageReportWire {
    if (report.status !== "not_fetched" || this.options.supportsNotFetched?.() === true)
      return report;
    return { ...report, status: "unavailable", error: "" };
  }

  private hasSessionScope(agentId: string | undefined): boolean {
    return (
      agentId !== undefined && this.options.getAgent(agentId)?.session?.usageSession?.() != null
    );
  }

  private async mergeSavedUsage(
    forceRefresh: boolean | undefined,
    reportIds: string[] | undefined,
    reports: UsageReportEntry[],
  ): Promise<UsageReportEntry[]> {
    // Saved metadata is scoped by the same ids, so an agent-scoped request never
    // reads another account's saved connections before the filter below runs.
    // The owner gate runs before the cache is read and again below before anything is published.
    const listSaved = this.options.listSavedUsage;
    const token = this.options.readToken;
    const load = async () =>
      (await listSaved?.({ forceRefresh, reportIds, existingReports: reports })) ?? [];
    const saved = this.options.canManage?.()
      ? token && listSaved
        ? await this.savedUsageCache.read(
            JSON.stringify([
              [...(reportIds ?? [])].sort(),
              reportIds === undefined,
              reports.map((entry) => `${entry.id}@${entry.fetchedAt}`).sort(),
            ]),
            token(),
            load,
            { force: forceRefresh === true },
          )
        : await load()
      : [];
    // Saved profile metadata has the same owner gate as provider.keys. Recheck
    // after account reads so a revocation cannot publish a late inventory.
    return this.options.canManage?.()
      ? [...new Map([...reports, ...saved].map((entry) => [entry.id, entry])).values()]
      : reports;
  }

  /**
   * The report ids an agent spends, resolved here so the client never holds an
   * agent-to-report identity that goes stale when the model selects another key.
   * `null` means the request was not agent-scoped; an empty array means the agent
   * has no resolvable account, which is reported as no reports rather than as an
   * error, preserving the previous host contract and avoiding global discovery.
   */
  private async resolveAgentScope(agentId: string): Promise<string[]> {
    const getAgent = this.options.getAgent;
    if (typeof getAgent !== "function") return [];
    const agent = getAgent(agentId);
    if (!agent) return [];
    try {
      const reference = (await agent.session?.getUsageReference?.()) ?? null;
      if (!reference) return [];
      const reportId = await this.options.runtime!.resolveUsageReference?.(reference);
      return reportId ? [reportId] : [];
    } catch {
      // A stale session must not fail the whole request; fall back to no scope.
      this.options.logger.warn("Agent usage scope failed");
      return [];
    }
  }

  private async resolveSessionUsage(runtime: NonNullable<UsageSessionOptions["runtime"]>) {
    const references = await Promise.all(
      this.options.listAgents().map(async (agent) => {
        try {
          return await agent.session?.getUsageReference?.();
        } catch {
          this.options.logger.warn("Usage session identity failed");
          return null;
        }
      }),
    );
    const unique: UsageReference[] = [];
    for (const reference of references) {
      if (reference && !unique.some((previous) => isDeepStrictEqual(previous, reference)))
        unique.push(reference);
    }
    await Promise.all(
      unique.map(async (reference) => {
        try {
          await runtime.resolveUsageReference(reference);
        } catch {
          // One failed identity cannot hide other accounts or disclose provider credentials.
          this.options.logger.warn("Usage session identity failed");
        }
      }),
    );
  }

  async handleResolveAgentReport(
    msg: Extract<SessionInboundMessage, { type: "agent.resolve_usage_report.request" }>,
  ): Promise<void> {
    try {
      if (!this.options.runtime) throw new Error("Plugin runtime is unavailable");
      const agent = this.options.getAgent(msg.agentId);
      if (!agent) {
        this.emitError(msg, new Error(`Agent not found: ${msg.agentId}`), "agent_not_found");
        return;
      }
      const reference = (await agent.session?.getUsageReference?.()) ?? null;
      const reportId = reference
        ? await this.options.runtime.resolveUsageReference(reference)
        : null;
      this.options.emit({
        type: "agent.resolve_usage_report.response",
        payload: { requestId: msg.requestId, reportId },
      });
    } catch (error) {
      this.emitError(msg, error, "agent_resolve_usage_report_failed");
    }
  }

  // COMPAT(providerUsageList): added in v0.9.3, remove after 2027-03-26.
  async handleLegacyList(
    msg: Extract<SessionInboundMessage, { type: "provider.usage.list.request" }>,
  ): Promise<void> {
    if (this.options.isEnabled?.() === false) {
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          error: "Usage is off on this host.",
          code: "provider_usage_list_failed",
        },
      });
      return;
    }
    try {
      if (!this.options.legacyUsage && !this.options.runtime)
        throw new Error("Usage service is unavailable");
      const token = this.options.readToken;
      const usage = token
        ? await this.legacyUsageCache.read("legacy", token(), () => this.loadLegacyUsage())
        : await this.loadLegacyUsage();
      this.options.emit({
        type: "provider.usage.list.response",
        payload: {
          requestId: msg.requestId,
          fetchedAt: usage.fetchedAt,
          providers: usage.providers,
        },
      });
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      this.options.logger.error({ err }, "Failed to list provider usage");
      this.options.emit({
        type: "rpc_error",
        payload: {
          requestId: msg.requestId,
          requestType: msg.type,
          error: `Failed to list provider usage: ${err.message}`,
          code: "provider_usage_list_failed",
        },
      });
    }
  }

  private async loadLegacyUsage(): Promise<{ fetchedAt: string; providers: ProviderUsage[] }> {
    const [hostUsage, sourceUsage] = await Promise.all([
      this.options.legacyUsage?.listUsage(),
      this.options.runtime?.listLegacyUsage(),
    ]);
    const providers = [...(hostUsage?.providers ?? [])];
    for (const provider of sourceUsage?.providers ?? []) {
      if (
        !(hostUsage?.providers ?? []).some(
          (existing) =>
            existing.providerId === provider.providerId &&
            existing.displayName === provider.displayName,
        )
      ) {
        providers.push(provider);
      }
    }
    return { fetchedAt: hostUsage?.fetchedAt ?? sourceUsage!.fetchedAt, providers };
  }

  private emitError(
    msg: Extract<
      SessionInboundMessage,
      { type: "usage.list_reports.request" | "agent.resolve_usage_report.request" }
    >,
    error: unknown,
    code: string,
  ): void {
    this.options.emit({
      type: "rpc_error",
      payload: {
        requestId: msg.requestId,
        requestType: msg.type,
        error: error instanceof Error ? error.message : String(error),
        code,
      },
    });
  }
}
