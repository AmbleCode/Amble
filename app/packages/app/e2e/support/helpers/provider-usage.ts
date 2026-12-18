import type { Page } from "@playwright/test";
import type { ProviderUsage } from "@getpaseo/protocol/messages";
import type { ProviderSnapshotEntry } from "@getpaseo/protocol/agent-types";
import { daemonWsRoutePattern } from "./daemon-port";

interface ProviderUsageFixturePayload {
  fetchedAt: string;
  providers: ProviderUsage[];
}

export interface ProviderUsageFixture {
  requestCount(): number;
  waitForRequestCount(count: number): Promise<void>;
  /** Requests scoped to one agent, which are what the details fetch. */
  agentRequestCount(): number;
  waitForAgentRequestCount(count: number): Promise<void>;
}

type WebSocketMessage = string | Buffer;

function parseJson(message: WebSocketMessage): unknown {
  const raw = typeof message === "string" ? message : message.toString("utf8");
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getSessionMessage(message: WebSocketMessage): Record<string, unknown> | null {
  const envelope = parseJson(message);
  if (!envelope || typeof envelope !== "object") {
    return null;
  }
  const maybeEnvelope = envelope as { type?: unknown; message?: unknown };
  if (maybeEnvelope.type !== "session" || !maybeEnvelope.message) {
    return null;
  }
  if (typeof maybeEnvelope.message !== "object") {
    return null;
  }
  return maybeEnvelope.message as Record<string, unknown>;
}

/**
 * One provider of a fixture as the usage report its host would list. A host hides a switched-off
 * provider's report by default.
 */
function toUsageReport(provider: ProviderUsage, fetchedAt: string, switchedOff: boolean) {
  return {
    ...(switchedOff ? { defaultEnabled: false } : {}),
    id: provider.providerId,
    sourceId: provider.providerId,
    sourceLabel: provider.displayName,
    account: {},
    fetchedAt,
    report: {
      status: provider.status,
      windows: provider.windows,
      balances: provider.balances ?? undefined,
      details: provider.details ?? undefined,
      planLabel: provider.planLabel ?? undefined,
      error: provider.error ?? undefined,
    },
  };
}

function withProviderUsageFeature(message: WebSocketMessage): string | null {
  const envelope = parseJson(message);
  if (!envelope || typeof envelope !== "object") {
    return null;
  }
  const maybeEnvelope = envelope as {
    type?: unknown;
    message?: {
      type?: unknown;
      payload?: Record<string, unknown>;
    };
  };
  const payload = maybeEnvelope.message?.payload;
  if (
    maybeEnvelope.type !== "session" ||
    maybeEnvelope.message?.type !== "status" ||
    payload?.status !== "server_info"
  ) {
    return null;
  }
  return JSON.stringify({
    ...maybeEnvelope,
    message: {
      ...maybeEnvelope.message,
      payload: {
        ...payload,
        features: {
          ...(typeof payload.features === "object" && payload.features !== null
            ? payload.features
            : {}),
          providerUsageList: true,
          providersSnapshot: true,
        },
      },
    },
  });
}

export async function installProviderUsageFixture(
  page: Page,
  payloads: ProviderUsageFixturePayload[],
  entries: ProviderSnapshotEntry[] = [
    ...new Set(
      payloads.flatMap((payload) => payload.providers.map((provider) => provider.providerId)),
    ),
  ].map((provider) => ({ provider, enabled: true, status: "ready" })),
  options: {
    /**
     * Serve the next host payload only to an explicit refresh. The page may read host usage
     * more than once on its own, and those reads must not use up the scripted refresh answer.
     */
    advanceHostPayloadOnRefresh?: boolean;
  } = {},
): Promise<ProviderUsageFixture> {
  let requests = 0;
  let hostRefreshes = 0;
  let hostRequests = 0;
  let agentRequests = 0;
  const switchedOff = new Set<string>(
    entries.filter((entry) => entry.enabled === false).map((entry) => entry.provider),
  );
  const waiters: Array<{ count: number; resolve: () => void }> = [];
  const agentWaiters: Array<{ count: number; resolve: () => void }> = [];

  function notifyWaiters() {
    for (const waiter of waiters.splice(0)) {
      if (requests >= waiter.count) {
        waiter.resolve();
      } else {
        waiters.push(waiter);
      }
    }
  }

  function notifyAgentWaiters() {
    for (const waiter of agentWaiters.splice(0)) {
      if (agentRequests >= waiter.count) {
        waiter.resolve();
      } else {
        agentWaiters.push(waiter);
      }
    }
  }

  function payloadForRequest(count: number): ProviderUsageFixturePayload {
    const index = Math.min(count - 1, payloads.length - 1);
    const payload = payloads[index];
    if (!payload) {
      throw new Error("Provider usage fixture requires at least one payload.");
    }
    return payload;
  }

  await page.routeWebSocket(daemonWsRoutePattern(), (ws) => {
    const server = ws.connectToServer();

    ws.onMessage((message) => {
      const sessionMessage = getSessionMessage(message);
      if (sessionMessage?.type === "get_providers_snapshot_request") {
        ws.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "get_providers_snapshot_response",
              payload: {
                requestId: sessionMessage.requestId,
                cwd: sessionMessage.cwd,
                generatedAt: new Date().toISOString(),
                entries,
              },
            },
          }),
        );
        return;
      }
      if (sessionMessage?.type === "usage.list_reports.request") {
        requests += 1;
        // An agent-scoped request is the details' own fetch; host reports come from other surfaces.
        // Each stream has its own scripted answers, so one surface cannot consume another's.
        const agentScoped =
          typeof sessionMessage.agentId === "string" && sessionMessage.agentId.length > 0;
        if (agentScoped) {
          agentRequests += 1;
          notifyAgentWaiters();
        } else {
          hostRequests += 1;
          if (sessionMessage.forceRefresh === true) hostRefreshes += 1;
        }
        const requestId = sessionMessage.requestId;
        if (typeof requestId !== "string") {
          throw new Error("usage.list_reports.request missing requestId");
        }
        const payload = payloadForRequest(
          agentScoped
            ? agentRequests
            : options.advanceHostPayloadOnRefresh
              ? hostRefreshes + 1
              : hostRequests,
        );
        notifyWaiters();
        ws.send(
          JSON.stringify({
            type: "session",
            message: {
              type: "usage.list_reports.response",
              payload: {
                requestId,
                reports: payload.providers.map((provider) =>
                  toUsageReport(provider, payload.fetchedAt, switchedOff.has(provider.providerId)),
                ),
              },
            },
          }),
        );
        return;
      }
      server.send(message);
    });

    server.onMessage((message) => {
      // Keep daemon background catalog updates from replacing this fixture's selections.
      if (getSessionMessage(message)?.type === "providers_snapshot_update") return;
      const serverInfo = typeof message === "string" ? withProviderUsageFeature(message) : null;
      ws.send(serverInfo ?? message);
    });
  });

  return {
    requestCount() {
      return requests;
    },
    waitForRequestCount(count: number) {
      if (requests >= count) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        waiters.push({ count, resolve });
      });
    },
    agentRequestCount() {
      return agentRequests;
    },
    waitForAgentRequestCount(count: number) {
      if (agentRequests >= count) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => {
        agentWaiters.push({ count, resolve });
      });
    },
  };
}
