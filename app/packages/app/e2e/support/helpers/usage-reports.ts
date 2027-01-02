// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Modified by Amble: the fixture also scripts provider summaries, provider snapshots, usage resets and agent-scoped reports.
import type { UsageResetAvailability, UsageResetOutcome } from "@getpaseo/protocol/usage-resets";
import type { Page } from "@playwright/test";
import type { UsageReportEntry, ProviderUsage } from "@getpaseo/protocol/messages";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import type { AmbleRoutingConnectionUsage } from "@getpaseo/protocol/amble-routing";
import { fromAmbleWire } from "@getpaseo/protocol/amble-wire-names";
import { daemonWsRoutePattern, wsRoutePatternForPort } from "./daemon-port";
import { parseWsJsonFrame } from "./ws-frames";

export interface UsageListRequest {
  forceRefresh: boolean;
  reportIds?: string[];
  agentId?: string;
}

export interface UsageReportsFixture {
  listRequests(): UsageListRequest[];
  /** Agent-scoped usage requests: `usage.list_reports` with an `agentId`, or the legacy resolve. */
  agentRequests(): Array<{ agentId: string }>;
  waitForListRequests(count: number): Promise<void>;
  waitForAgentRequests(count: number): Promise<void>;
  /** Waits until the app holds an active `status.usage_report_changed` subscription. */
  waitForUsageReportSubscription(): Promise<void>;
  /** Pushes a `status.usage_report_changed` update to every active app subscription. */
  pushReportUpdate(report: UsageReportEntry): void;
  /** Runs `action`, then waits until the app has received the agent's next usage scope. */
  untilUsageScopeChanges(agentId: string, action: () => Promise<unknown>): Promise<void>;
  /** Waits until all forwarded daemon RPCs and pings on the intercepted socket have settled. */
  waitForSettledTransport(): Promise<void>;
}

interface UsageReportsFixtureOptions {
  /** Provider summaries answered to `provider.usage.list.request`. */
  providers?: ProviderUsage[];
  /** Optional selections for summaries; otherwise the isolated host keeps its real snapshot. */
  providerEntries?: ProviderSnapshotEntry[];
  /**
   * Successive report IDs each agent-scoped request spends, as the host resolves them
   * at fetch time; the last one repeats. `null` means the agent spends no resolvable
   * account, which the host answers as no reports rather than as another account's.
   */
  agentReportIds?: Array<string | null>;
  /**
   * Advertise `features.usageAgentScope`. False simulates a released computer, which scopes
   * `usage.list_reports` by `agentId` without saying so.
   */
  usageAgentScope?: boolean;
  resets?: {
    read(): UsageResetAvailability;
    consume(key: string): UsageResetOutcome | { error: string };
  };
  /**
   * Successive `usage.list_reports` responses; the last one repeats. `{ error }` fails that
   * request; a function builds the response from the request when it arrives (e.g. a fresh
   * `fetchedAt`, or a different answer to a forced refresh).
   */
  lists?: Array<UsageListResponse | ((request: UsageListRequest) => UsageListResponse)>;
  /**
   * False simulates a host with no usage reporting capability. A function is read each time the
   * app connects, so a reload can switch it.
   */
  usageSupported?: boolean | (() => boolean);
  usageSettingSupported?: boolean;
  /** Overrides `server_info.features.usageReportUpdates` when set. */
  usageReportUpdates?: boolean;
  /** Released hosts expose provider.usage.list with no source icons. */
  providerUsageListOnly?: boolean;
  /** The host daemon's port; defaults to the E2E daemon. */
  port?: number;
  /**
   * Per-connection readings answered to `lyre.routing.usage.get.request`, as the host's routing
   * usage store would. Setting it also advertises Amble Routing on the host.
   */
  routingConnections?: AmbleRoutingConnectionUsage[];
}

/**
 * A list of reports, a request error, or a stream: reports sent in order, where a promise holds
 * the rest of the stream and the response until it settles, like a slow source.
 */
export type UsageListResponse =
  | UsageReportEntry[]
  | { error: string }
  | { stream: Array<UsageReportEntry | Promise<unknown>> };

type WebSocketMessage = string | Buffer;

function parseJson(message: WebSocketMessage): unknown {
  return parseWsJsonFrame(message);
}

function getSessionMessage(message: WebSocketMessage): Record<string, unknown> | null {
  const envelope = parseJson(message) as { type?: unknown; message?: unknown } | null;
  if (!envelope || envelope.type !== "session" || typeof envelope.message !== "object") {
    return null;
  }
  // A current daemon and app speak the Amble message names; the handlers match the earlier ones.
  return fromAmbleWire(envelope.message) as Record<string, unknown>;
}

function withUsageSupportFeature(
  message: WebSocketMessage,
  enabled: boolean,
  providerUsageListOnly: boolean,
  usageSettingSupported: boolean,
  resets: boolean,
  agentScope: boolean,
  usageReportUpdates?: boolean,
  routing?: boolean,
): string | null {
  const envelope = parseJson(message) as {
    type?: unknown;
    message?: { type?: unknown; payload?: Record<string, unknown> };
  } | null;
  const payload = envelope?.message?.payload;
  if (
    envelope?.type !== "session" ||
    envelope.message?.type !== "status" ||
    payload?.status !== "server_info"
  ) {
    return null;
  }
  const features =
    typeof payload.features === "object" && payload.features !== null ? payload.features : {};
  return JSON.stringify({
    ...envelope,
    message: {
      ...envelope.message,
      payload: {
        ...payload,
        features: {
          ...features,
          usageSetting: usageSettingSupported ? true : undefined,
          usageSources: enabled && !providerUsageListOnly,
          providerUsageList: enabled,
          usageResets: resets,
          usageAgentScope: enabled && !providerUsageListOnly && agentScope,
          ...(usageReportUpdates !== undefined ? { usageReportUpdates } : {}),
          ...(routing ? { ambleRouting: true } : {}),
        },
      },
    },
  });
}

function agentUsageScope(message: WebSocketMessage): { agentId: string; key: string } | null {
  const envelope = parseJson(message) as {
    type?: unknown;
    message?: {
      type?: unknown;
      payload?: { kind?: unknown; agent?: { id?: unknown; usageScopeKey?: unknown } };
    };
  } | null;
  const agent = envelope?.message?.payload?.agent;
  if (
    envelope?.message?.type !== "agent_update" ||
    envelope.message.payload?.kind !== "upsert" ||
    typeof agent?.id !== "string" ||
    typeof agent.usageScopeKey !== "string"
  ) {
    return null;
  }
  return { agentId: agent.id, key: agent.usageScopeKey };
}

function pick<T>(values: T[], index: number): T {
  const value = values[Math.min(index, values.length - 1)];
  if (value === undefined) throw new Error("Usage fixture requires at least one response.");
  return value;
}

function createCounter() {
  let count = 0;
  const waiters: Array<{ count: number; resolve: () => void }> = [];
  return {
    increment() {
      count += 1;
      for (const waiter of waiters.splice(0)) {
        if (count >= waiter.count) waiter.resolve();
        else waiters.push(waiter);
      }
    },
    waitFor(target: number): Promise<void> {
      if (count >= target) return Promise.resolve();
      return new Promise((resolve) => waiters.push({ count: target, resolve }));
    },
  };
}

function handleProviderSnapshotRequest(
  request: Record<string, unknown> | null,
  entries: ProviderSnapshotEntry[] | undefined,
  send: (message: string) => void,
): boolean {
  if (
    !entries ||
    request?.type !== "get_providers_snapshot_request" ||
    typeof request.requestId !== "string"
  )
    return false;
  send(
    JSON.stringify({
      type: "session",
      message: {
        type: "get_providers_snapshot_response",
        payload: {
          requestId: request.requestId,
          cwd: request.cwd,
          generatedAt: new Date().toISOString(),
          entries,
        },
      },
    }),
  );
  return true;
}

function handleRoutingUsageRequest(
  request: Record<string, unknown> | null,
  connections: AmbleRoutingConnectionUsage[] | undefined,
  send: (message: string) => void,
): boolean {
  if (
    !connections ||
    request?.type !== "lyre.routing.usage.get.request" ||
    typeof request.requestId !== "string"
  )
    return false;
  send(
    JSON.stringify({
      type: "session",
      message: {
        type: "lyre.routing.usage.get.response",
        payload: { requestId: request.requestId, entries: [], connections, error: null },
      },
    }),
  );
  return true;
}

function handleResetRequest(
  request: Record<string, unknown> | null,
  resets: UsageReportsFixtureOptions["resets"],
  send: (message: string) => void,
): boolean {
  const requestId = request?.requestId;
  if (typeof requestId !== "string") return false;
  if (request?.type === "usage.reset.read.request") {
    send(
      JSON.stringify({
        type: "session",
        message: {
          type: "usage.reset.read.response",
          payload: {
            requestId,
            availability: resets?.read() ?? { status: "unavailable", reason: "unsupported" },
          },
        },
      }),
    );
    return true;
  }
  if (request?.type !== "usage.reset.consume.request") return false;
  const result = resets?.consume(String(request.idempotencyKey)) ?? {
    error: "Reset fixture unavailable",
  };
  send(
    JSON.stringify({
      type: "session",
      message:
        typeof result === "string"
          ? { type: "usage.reset.consume.response", payload: { requestId, outcome: result } }
          : {
              type: "rpc_error",
              payload: {
                requestId,
                requestType: request.type,
                code: "usage_reset_result_unknown",
                error: result.error,
              },
            },
    }),
  );
  return true;
}

function handleProviderSummaryRequest(
  request: Record<string, unknown> | null,
  options: UsageReportsFixtureOptions,
  send: (message: string) => void,
): boolean {
  const requestId = request?.requestId;
  if (
    request?.type !== "provider.usage.list.request" ||
    options.providerUsageListOnly ||
    typeof requestId !== "string"
  )
    return false;
  send(
    JSON.stringify({
      type: "session",
      message: {
        type: "provider.usage.list.response",
        payload: {
          requestId,
          fetchedAt: new Date().toISOString(),
          providers: options.providers ?? [],
        },
      },
    }),
  );
  return true;
}

/** Provider summaries, usage resets and routing usage, each answered from the fixture's script. */
function handleScriptedRequest(
  request: Record<string, unknown> | null,
  options: UsageReportsFixtureOptions,
  send: (message: string) => void,
): boolean {
  return (
    handleProviderSummaryRequest(request, options, send) ||
    handleResetRequest(request, options.resets, send) ||
    handleRoutingUsageRequest(request, options.routingConnections, send)
  );
}

/** Records an agent-scoped list and returns the report it is scripted to see. */
function recordAgentScope(
  request: Record<string, unknown>,
  options: Parameters<typeof handleAgentReportRequest>[2],
  agentRequests: Parameters<typeof handleAgentReportRequest>[3],
  agentCounter: Parameters<typeof handleAgentReportRequest>[4],
): string | null | undefined {
  if (typeof request.agentId !== "string") return undefined;
  agentRequests.push({ agentId: request.agentId });
  agentCounter.increment();
  if (options.agentReportIds === undefined) return undefined;
  return pick(options.agentReportIds, agentRequests.length - 1);
}

function handleAgentReportRequest(
  request: Record<string, unknown> | null,
  requestId: unknown,
  options: UsageReportsFixtureOptions,
  agentRequests: Array<{ agentId: string }>,
  agentCounter: ReturnType<typeof createCounter>,
  send: (message: string) => void,
): boolean {
  if (request?.type === "agent.resolve_usage_report.request" && typeof requestId === "string") {
    agentRequests.push({ agentId: String(request.agentId) });
    const reportId = pick(options.agentReportIds ?? [null], agentRequests.length - 1);
    send(
      JSON.stringify({
        type: "session",
        message: {
          type: "agent.resolve_usage_report.response",
          payload: { requestId, reportId },
        },
      }),
    );
    agentCounter.increment();
    return true;
  }
  return false;
}

function trackUsageReportSubscriptionMessage(
  request: Record<string, unknown> | null,
  pendingUsageSubRequestIds: Set<string>,
  usageReportSubscriptions: Map<string, { send: (payload: string) => void }>,
  socketSubIds: Set<string>,
): void {
  if (
    request?.type === "session.events.set_subscription.request" &&
    typeof request.requestId === "string" &&
    Array.isArray(request.events) &&
    request.events.includes("status.usage_report_changed")
  ) {
    pendingUsageSubRequestIds.add(request.requestId);
  }
  if (
    request?.type === "subscription.release.request" &&
    typeof request.subscriptionId === "string"
  ) {
    usageReportSubscriptions.delete(request.subscriptionId);
    socketSubIds.delete(request.subscriptionId);
  }
}

export async function installUsageReportsFixture(
  page: Page,
  options: UsageReportsFixtureOptions,
): Promise<UsageReportsFixture> {
  // Keep the ESM protocol module in the same loader as the compiled daemon client.
  // Playwright's CJS transform cannot expose all chained schema exports to ESM.
  const { toUsageReportWire } = await import("@getpaseo/protocol/messages");
  const listRequests: UsageListRequest[] = [];
  const agentRequests: Array<{ agentId: string }> = [];
  const listCounter = createCounter();
  const agentCounter = createCounter();
  const usageReportSubscriptions = new Map<string, { send: (payload: string) => void }>();
  const usageReportSubCounter = createCounter();
  const inFlightRequests = new Set<string>();
  let inFlightPings = 0;
  const settledWaiters = new Set<() => void>();
  const notifyIfSettled = () => {
    if (inFlightRequests.size > 0 || inFlightPings > 0) return;
    for (const resolve of settledWaiters) resolve();
    settledWaiters.clear();
  };
  const usageScopes = new Map<string, string>();
  const usageScopeChanges = new Map<string, ReturnType<typeof createCounter>>();
  const usageScopeCounts = new Map<string, number>();
  const usageScopeCounter = (agentId: string) => {
    const existing = usageScopeChanges.get(agentId);
    if (existing) return existing;
    const created = createCounter();
    usageScopeChanges.set(agentId, created);
    return created;
  };
  const usageSupported = options.usageSupported ?? true;
  const isUsageSupported = () =>
    typeof usageSupported === "function" ? usageSupported() : usageSupported;
  const providerUsageListOnly = options.providerUsageListOnly ?? false;
  const requestType = providerUsageListOnly
    ? "provider.usage.list.request"
    : "usage.list_reports.request";

  const route =
    options.port === undefined ? daemonWsRoutePattern() : wsRoutePatternForPort(`${options.port}`);
  await page.routeWebSocket(route, (ws) => {
    const server = ws.connectToServer();
    const pendingUsageSubRequestIds = new Set<string>();
    const socketSubIds = new Set<string>();
    const socketRequestIds = new Set<string>();
    let socketPings = 0;

    ws.onClose(() => {
      for (const id of socketSubIds) usageReportSubscriptions.delete(id);
      socketSubIds.clear();
      for (const id of socketRequestIds) inFlightRequests.delete(id);
      socketRequestIds.clear();
      inFlightPings = Math.max(0, inFlightPings - socketPings);
      socketPings = 0;
      notifyIfSettled();
    });

    // Counts what the host still owes an answer to, then passes the message on.
    const forwardToHost = (message: WebSocketMessage, ping: boolean, requestId: unknown) => {
      if (ping) {
        socketPings += 1;
        inFlightPings += 1;
      } else if (typeof requestId === "string") {
        socketRequestIds.add(requestId);
        inFlightRequests.add(requestId);
      }
      server.send(message);
    };

    ws.onMessage((message) => {
      const envelope = parseJson(message) as { type?: unknown } | null;
      const request = getSessionMessage(message);
      const requestId = request?.requestId;
      trackUsageReportSubscriptionMessage(
        request,
        pendingUsageSubRequestIds,
        usageReportSubscriptions,
        socketSubIds,
      );
      if (
        handleProviderSnapshotRequest(request, options.providerEntries, (response) =>
          ws.send(response),
        )
      )
        return;
      if (handleScriptedRequest(request, options, (response) => ws.send(response))) return;
      if (request?.type === requestType && typeof requestId === "string") {
        const listRequest: UsageListRequest = {
          forceRefresh: request.forceRefresh === true,
          reportIds: Array.isArray(request.reportIds) ? (request.reportIds as string[]) : undefined,
          agentId: typeof request.agentId === "string" ? request.agentId : undefined,
        };
        listRequests.push(listRequest);
        const scripted = pick(options.lists ?? [[]], listRequests.length - 1);
        const response = typeof scripted === "function" ? scripted(listRequest) : scripted;
        if ("error" in response) {
          ws.send(
            JSON.stringify({
              type: "session",
              message: providerUsageListOnly
                ? {
                    type: "rpc_error",
                    payload: { requestId, requestType, error: response.error, code: "transport" },
                  }
                : {
                    type: "usage.list_reports.response",
                    payload: { requestId, reports: [], error: response.error },
                  },
            }),
          );
          listCounter.increment();
          return;
        }
        const scopedId = recordAgentScope(request, options, agentRequests, agentCounter);
        const selected = (entry: UsageReportEntry) =>
          scopedId === undefined || entry.id === scopedId;
        const toWire = (reports: UsageReportEntry[]) =>
          reports.map((entry) => ({ ...entry, report: toUsageReportWire(entry.report) }));
        const sendUpdate = (report: UsageReportEntry) =>
          request.stream === true &&
          ws.send(
            JSON.stringify({
              type: "session",
              message: { type: "usage.list_reports.update", payload: { requestId, report } },
            }),
          );
        if ("stream" in response) {
          void (async () => {
            const streamed: UsageReportEntry[] = [];
            for (const item of response.stream) {
              if (item instanceof Promise) await item;
              else if (selected(item)) {
                streamed.push(item);
                sendUpdate(item);
              }
            }
            ws.send(
              JSON.stringify({
                type: "session",
                message: {
                  type: "usage.list_reports.response",
                  payload: { requestId, reports: toWire(streamed), error: null },
                },
              }),
            );
            listCounter.increment();
          })();
          return;
        }
        const ids = Array.isArray(request.reportIds) ? request.reportIds : null;
        const reports = response.filter(
          (entry) => selected(entry) && (!ids || ids.includes(entry.id)),
        );
        if (!providerUsageListOnly) {
          for (const report of reports) sendUpdate(report);
        }
        const reply = providerUsageListOnly
          ? {
              type: "provider.usage.list.response",
              payload: {
                requestId,
                fetchedAt: new Date().toISOString(),
                providers: reports.map((entry) => ({
                  providerId: entry.sourceId,
                  displayName: entry.sourceLabel,
                  fetchedAt: entry.fetchedAt,
                  status: entry.report.status,
                  windows: entry.report.status === "available" ? entry.report.windows : [],
                  balances: entry.report.status === "available" ? entry.report.balances : undefined,
                  details: entry.report.status === "available" ? entry.report.details : undefined,
                  planLabel:
                    entry.report.status === "available" ? (entry.report.planLabel ?? null) : null,
                  error: entry.report.status === "error" ? entry.report.error : null,
                })),
              },
            }
          : {
              type: "usage.list_reports.response",
              payload: { requestId, reports: toWire(reports), error: null },
            };
        ws.send(JSON.stringify({ type: "session", message: reply }));
        listCounter.increment();
        return;
      }
      if (
        handleAgentReportRequest(
          request,
          requestId,
          options,
          agentRequests,
          agentCounter,
          (response) => ws.send(response),
        )
      )
        return;
      forwardToHost(message, envelope?.type === "ping", requestId);
    });

    server.onMessage((message) => {
      if (
        options.providerEntries &&
        getSessionMessage(message)?.type === "providers_snapshot_update"
      )
        return;
      const envelope = parseJson(message) as { type?: unknown } | null;
      const sessionMessage = getSessionMessage(message);
      const responsePayload = sessionMessage?.payload as { requestId?: unknown } | undefined;
      const settleOutbound = () => {
        if (envelope?.type === "pong" && socketPings > 0) {
          socketPings -= 1;
          inFlightPings = Math.max(0, inFlightPings - 1);
          notifyIfSettled();
        } else if (
          typeof responsePayload?.requestId === "string" &&
          socketRequestIds.delete(responsePayload.requestId)
        ) {
          inFlightRequests.delete(responsePayload.requestId);
          notifyIfSettled();
        }
      };
      const subPayload =
        sessionMessage?.type === "session.events.set_subscription.response"
          ? (sessionMessage.payload as
              | { requestId?: unknown; subscriptionId?: unknown }
              | undefined)
          : undefined;
      if (
        typeof subPayload?.requestId === "string" &&
        pendingUsageSubRequestIds.delete(subPayload.requestId) &&
        typeof subPayload.subscriptionId === "string"
      ) {
        usageReportSubscriptions.set(subPayload.subscriptionId, {
          send: (payload) => ws.send(payload),
        });
        socketSubIds.add(subPayload.subscriptionId);
        ws.send(message);
        settleOutbound();
        usageReportSubCounter.increment();
        return;
      }
      const serverInfo =
        typeof message === "string"
          ? withUsageSupportFeature(
              message,
              isUsageSupported(),
              providerUsageListOnly,
              options.usageSettingSupported ?? true,
              Boolean(options.resets),
              options.usageAgentScope ?? true,
              options.usageReportUpdates,
              options.routingConnections !== undefined,
            )
          : null;
      const scope = agentUsageScope(message);
      if (scope && usageScopes.get(scope.agentId) !== scope.key) {
        usageScopes.set(scope.agentId, scope.key);
        usageScopeCounts.set(scope.agentId, (usageScopeCounts.get(scope.agentId) ?? 0) + 1);
        // The app must hold the new scope before a test acts on it.
        ws.send(serverInfo ?? message);
        settleOutbound();
        usageScopeCounter(scope.agentId).increment();
        return;
      }
      ws.send(serverInfo ?? message);
      settleOutbound();
    });
  });

  return {
    listRequests: () => [...listRequests],
    agentRequests: () => [...agentRequests],
    waitForListRequests: (count) => listCounter.waitFor(count),
    waitForAgentRequests: (count) => agentCounter.waitFor(count),
    waitForUsageReportSubscription: () => usageReportSubCounter.waitFor(1),
    pushReportUpdate: (report) => {
      for (const [subscriptionId, target] of usageReportSubscriptions) {
        target.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "usage_report_changed",
                subscriptionId,
                report,
              },
            },
          }),
        );
      }
    },
    untilUsageScopeChanges: async (agentId, action) => {
      const next = (usageScopeCounts.get(agentId) ?? 0) + 1;
      await action();
      await usageScopeCounter(agentId).waitFor(next);
    },
    waitForSettledTransport: () =>
      inFlightRequests.size === 0 && inFlightPings === 0
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            settledWaiters.add(resolve);
          }),
  };
}
