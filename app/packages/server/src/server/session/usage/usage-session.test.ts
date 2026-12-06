// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import pino from "pino";
import { expect, test, vi } from "vitest";
import type { SessionOutboundMessage } from "../../messages.js";
import { UsageSession } from "./usage-session.js";
import type { AgentSession, UsageReference } from "../../agent/agent-sdk-types.js";
import { UsageSourceRegistry } from "../../plugins/usage-sources/index.js";

test("one Usage poll shares discovery across agents and deduplicates identical references", async () => {
  const registry = new UsageSourceRegistry();
  const accounts = Array.from({ length: 6 }, (_, index) => ({ key: `${index}`, input: { index } }));
  const discover = vi.fn(async () => accounts);
  registry.register({
    id: "fixture",
    label: "Fixture",
    discover,
    fetch: async () => ({ status: "available", windows: [] }),
  });
  const resolveUsageReference = vi.fn((reference: UsageReference) =>
    registry.resolveReference(reference),
  );
  const emit = vi.fn();
  const usage = new UsageSession({
    emit,
    listAgents: () =>
      Array.from({ length: 12 }, (_, index) => ({
        session: {
          getUsageReference: async () => ({ source: "fixture", input: { index: index % 6 } }),
        } as AgentSession,
      })),
    getAgent: () => null,
    runtime: {
      listUsageReports: (options) => registry.listReports(options),
      resolveUsageReference,
      listLegacyUsage: () => registry.listLegacyUsage(),
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "shared" });
  expect(discover).toHaveBeenCalledTimes(2);
  expect(resolveUsageReference).toHaveBeenCalledTimes(6);
  expect(emit.mock.calls[0][0].payload.reports.map((entry: { id: string }) => entry.id)).toEqual(
    accounts.map(({ key }) => `fixture:${key}`),
  );
});

function reportEntry(id: string): import("@getpaseo/protocol/messages").UsageReportEntry {
  return {
    id,
    account: {},
    fetchedAt: "2026-10-06T00:00:00.000Z",
    sourceId: "fixture",
    sourceLabel: "Fixture",
    report: { status: "available" as const, windows: [] },
  };
}

test.each(["reference", "identity"])(
  "a failed legacy %s lookup does not hide unrelated usage reports",
  async (failure) => {
    const emit = vi.fn();
    const warn = vi.fn();
    const entry = {
      id: "fixture:healthy",
      account: {},
      fetchedAt: "2026-10-02T00:00:00.000Z",
      sourceId: "fixture",
      sourceLabel: "Fixture",
      report: { status: "available" as const, windows: [] },
    };
    const failureText = "private-token /private/auth.json";
    const resolveUsageReference = vi.fn(async (reference: UsageReference) => {
      if (reference.input === "broken") throw new Error(failureText);
      return entry.id;
    });
    const listUsageReports = vi.fn(async () => [entry]);
    const logger = pino({ level: "silent" });
    logger.warn = warn;
    const usage = new UsageSession({
      emit,
      listAgents: () => [
        {
          session: {
            async getUsageReference() {
              if (failure === "reference") throw new Error(failureText);
              return { source: "fixture", input: "broken" };
            },
          } as AgentSession,
        },
        {
          session: {
            async getUsageReference() {
              return { source: "fixture", input: "healthy" };
            },
          } as AgentSession,
        },
      ],
      getAgent: () => null,
      runtime: {
        listUsageReports,
        resolveUsageReference,
        listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
      },
      logger,
    });

    await usage.handleListReports({ type: "usage.list_reports.request", requestId: "list" });

    expect(resolveUsageReference).toHaveBeenCalledWith({ source: "fixture", input: "healthy" });
    expect(listUsageReports).toHaveBeenCalledOnce();
    expect(emit).toHaveBeenCalledExactlyOnceWith({
      type: "usage.list_reports.response",
      payload: { requestId: "list", reports: [entry] },
    });
    expect(warn).toHaveBeenCalledExactlyOnceWith("Usage session identity failed");
    expect(JSON.stringify([emit.mock.calls, warn.mock.calls])).not.toContain(failureText);
  },
);

test("saved connection inventory requires owner access and drops late results after revocation", async () => {
  let allowed = false;
  const emit = vi.fn();
  const listSavedUsage = vi.fn(async () => {
    allowed = false;
    return [
      { id: "private-inventory" },
    ] as import("@getpaseo/protocol/messages").UsageReportEntry[];
  });
  const usage = new UsageSession({
    emit,
    canManage: () => allowed,
    listSavedUsage,
    listAgents: () => [],
    getAgent: () => null,
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference: async () => null,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "denied" });
  expect(listSavedUsage).not.toHaveBeenCalled();
  allowed = true;
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "revoked" });
  expect(listSavedUsage).toHaveBeenCalledOnce();
  expect(emit.mock.calls.map(([message]) => message.payload.reports)).toEqual([[], []]);
});

test.each(["unknown-agent", "unresolvable-reference"])(
  "an agent-scoped request with %s returns no reports rather than another account's",
  async (state) => {
    const emitted: SessionOutboundMessage[] = [];
    const listUsageReports = vi.fn(async () => [reportEntry("fixture:other-account")]);
    const warn = vi.fn();
    const logger = pino({ level: "silent" });
    logger.warn = warn;
    const usage = new UsageSession({
      emit: (message) => emitted.push(message),
      logger,
      getAgent: (agentId) =>
        state === "unknown-agent" || agentId !== "agent"
          ? null
          : {
              session: {
                async getUsageReference() {
                  if (state === "unresolvable-reference") throw new Error("private/auth.json");
                  return { source: "fixture", input: "agent" };
                },
              } as AgentSession,
            },
      listAgents: () => [],
      runtime: {
        listUsageReports,
        resolveUsageReference: async () => "fixture:agent-account",
        listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
      },
    });

    await usage.handleListReports({
      type: "usage.list_reports.request",
      requestId: "scoped",
      agentId: "agent",
    });

    // An empty scope selects nothing: the request must not widen to every report.
    expect(listUsageReports).toHaveBeenCalledWith({ forceRefresh: undefined, reportIds: [] });
    expect(emitted).toEqual([
      { type: "usage.list_reports.response", payload: { requestId: "scoped", reports: [] } },
    ]);
    expect(JSON.stringify([emitted, warn.mock.calls])).not.toContain("private/auth.json");
  },
);

test("an agent-scoped request resolves one account and excludes host-wide reports", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const requested: Array<{ forceRefresh?: boolean; reportIds?: string[] }> = [];
  const accounts = {
    "fixture:agent-account": reportEntry("fixture:agent-account"),
    "fixture:other-account": reportEntry("fixture:other-account"),
  };
  const resolveUsageReference = vi.fn(async () => "fixture:agent-account");
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    logger: pino({ level: "silent" }),
    getAgent: () => ({
      session: {
        async getUsageReference() {
          return { source: "fixture", input: "agent" };
        },
      } as AgentSession,
    }),
    listAgents: () => [],
    runtime: {
      listUsageReports: async (options) => {
        requested.push(options);
        // The host returns everything it holds; scoping is this handler's job.
        return Object.values(accounts);
      },
      resolveUsageReference,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
  });

  await usage.handleListReports({
    type: "usage.list_reports.request",
    requestId: "scoped",
    agentId: "agent",
    forceRefresh: true,
  });

  expect(resolveUsageReference).toHaveBeenCalledExactlyOnceWith({
    source: "fixture",
    input: "agent",
  });
  expect(requested).toEqual([{ forceRefresh: true, reportIds: ["fixture:agent-account"] }]);
  expect(emitted).toEqual([
    {
      type: "usage.list_reports.response",
      payload: {
        requestId: "scoped",
        reports: [
          { ...accounts["fixture:agent-account"], report: { status: "available", windows: [] } },
        ],
      },
    },
  ]);
});

test("agent scope excludes owner-visible saved reports for other accounts", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const listSavedUsage = vi.fn(async () => [
    { ...reportEntry("fixture:saved-other"), account: { label: "Saved other" } },
    { ...reportEntry("fixture:agent-account"), account: { label: "Saved agent" } },
  ]);
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    canManage: () => true,
    listSavedUsage,
    logger: pino({ level: "silent" }),
    getAgent: () => ({
      session: {
        async getUsageReference() {
          return { source: "fixture", input: "agent" };
        },
      } as AgentSession,
    }),
    listAgents: () => [],
    runtime: {
      listUsageReports: async () => [reportEntry("fixture:agent-account")],
      resolveUsageReference: async () => "fixture:agent-account",
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
  });

  await usage.handleListReports({
    type: "usage.list_reports.request",
    requestId: "scoped",
    agentId: "agent",
  });

  // Saved metadata is narrowed by the resolved id before it reaches the response.
  expect(listSavedUsage).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ reportIds: ["fixture:agent-account"] }),
  );
  const reports = (emitted[0] as { payload: { reports: Array<{ id: string }> } }).payload.reports;
  expect(reports.map((entry) => entry.id)).toEqual(["fixture:agent-account"]);
});

test("an unscoped request still resolves session identities", async () => {
  const resolveUsageReference = vi.fn(async () => "fixture:one");
  const usage = new UsageSession({
    emit: () => undefined,
    logger: pino({ level: "silent" }),
    listAgents: () => [
      {
        session: {
          async getUsageReference() {
            return { source: "fixture", input: "one" };
          },
        } as AgentSession,
      },
    ],
    getAgent: () => null,
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
  });

  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "unscoped" });

  expect(resolveUsageReference).toHaveBeenCalledWith({ source: "fixture", input: "one" });
});

test.each([undefined, false, true])("lists reports with streaming opt-in %s", async (stream) => {
  const emitted: SessionOutboundMessage[] = [];
  const requested: Array<{ forceRefresh?: boolean; reportIds?: string[] }> = [];
  const entry = {
    id: "fixture:one",
    account: {},
    fetchedAt: "2026-01-01T00:00:00.000Z",
    sourceId: "fixture",
    sourceLabel: "Fixture",
    report: { status: "available" as const, windows: [] },
  };
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    getAgent: () => null,
    listAgents: () => [],
    runtime: {
      resolveUsageReference: async () => null,
      async listUsageReports(options) {
        requested.push({ forceRefresh: options.forceRefresh, reportIds: options.reportIds });
        options.onReport?.(entry);
        return [entry];
      },
      async listLegacyUsage() {
        return { fetchedAt: "2026-01-01T00:00:00.000Z", providers: [] };
      },
    },
    logger: pino({ level: "silent" }),
  });

  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "list", stream });
  expect(requested).toEqual([{ forceRefresh: undefined, reportIds: undefined }]);
  expect(emitted).toEqual([
    ...(stream
      ? [{ type: "usage.list_reports.update", payload: { requestId: "list", report: entry } }]
      : []),
    { type: "usage.list_reports.response", payload: { requestId: "list", reports: [entry] } },
  ]);
});

test("surfaces a legacy usage-list failure as an rpc_error envelope", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    runtime: {
      async listUsageReports() {
        return [];
      },
      async listLegacyUsage(): Promise<never> {
        throw new Error("quota service down");
      },
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleLegacyList({ type: "provider.usage.list.request", requestId: "u1" });
  expect(emitted[0]).toMatchObject({
    type: "rpc_error",
    payload: { requestId: "u1", code: "provider_usage_list_failed" },
  });
});

test("unknown agent returns agent_not_found", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    listAgents: () => [],
    getAgent: () => null,
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference: async () => null,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleResolveAgentReport({
    type: "agent.resolve_usage_report.request",
    requestId: "missing",
    agentId: "missing",
  });
  expect(emitted[0]).toMatchObject({ type: "rpc_error", payload: { code: "agent_not_found" } });
});

test("retains host-owned Amble usage when the plugin runtime is unavailable", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const providers = [
    {
      providerId: "amble-ai",
      displayName: "Amble AI",
      status: "available",
      windows: [],
      balances: [],
    },
  ] as import("@getpaseo/protocol/messages").ProviderUsage[];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    listAgents: () => [],
    getAgent: () => null,
    legacyUsage: { listUsage: async () => ({ fetchedAt: "2026-09-28T00:00:00.000Z", providers }) },
    logger: pino({ level: "silent" }),
  });
  await usage.handleLegacyList({ type: "provider.usage.list.request", requestId: "lyre" });
  expect(emitted).toEqual([
    {
      type: "provider.usage.list.response",
      payload: { requestId: "lyre", fetchedAt: "2026-09-28T00:00:00.000Z", providers },
    },
  ]);
});

test("reset RPC denies read-only authority before dispatch and sanitizes errors", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const consume = vi.fn(async () => "reset" as const);
  let allowed = false;
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    canManage: () => allowed,
    listAgents: () => [],
    getAgent: () => null,
    logger: pino({ level: "silent" }),
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference: async () => null,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
      consumeUsageReset: consume,
    },
  });
  await usage.handleReset({
    type: "usage.reset.consume.request",
    requestId: "denied",
    reportId: "codex:account-a",
    idempotencyKey: "00000000-0000-4000-8000-000000000000",
  });
  expect(consume).not.toHaveBeenCalled();
  expect(emitted[0]).toMatchObject({ type: "rpc_error", payload: { code: "permission_denied" } });
  allowed = true;
  consume.mockRejectedValueOnce(new Error("secret-token /private/auth.json"));
  await usage.handleReset({
    type: "usage.reset.consume.request",
    requestId: "failed",
    reportId: "codex:account-a",
    idempotencyKey: "00000000-0000-4000-8000-000000000000",
  });
  expect(JSON.stringify(emitted)).not.toContain("secret-token");
  expect(emitted.at(-1)).toMatchObject({
    type: "rpc_error",
    payload: { code: "usage_reset_unavailable" },
  });
});

test("the reset provider sees revocation/session cleanup while initializing", async () => {
  let allowed = true;
  let finish!: () => void;
  const gate = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const emitted: SessionOutboundMessage[] = [];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    canManage: () => allowed,
    listAgents: () => [],
    getAgent: () => null,
    logger: pino({ level: "silent" }),
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference: async () => null,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
      consumeUsageReset: async (_report, _key, authorized) => {
        await gate;
        expect(authorized()).toBe(false);
        throw new Error("denied");
      },
    },
  });
  const operation = usage.handleReset({
    type: "usage.reset.consume.request",
    requestId: "revoked",
    reportId: "codex:account-a",
    idempotencyKey: "00000000-0000-4000-8000-000000000000",
  });
  allowed = false;
  finish();
  await operation;
  expect(emitted[0].type).toBe("rpc_error");
});

test.each([
  { peer: "a 0.2.3 peer without the capability", supports: undefined, status: "unavailable" },
  { peer: "a peer that denies the capability", supports: false, status: "unavailable" },
  { peer: "a current peer that advertises it", supports: true, status: "not_fetched" },
])("an unrefreshed manual source reaches $peer as $status", async ({ supports, status }) => {
  const emitted: SessionOutboundMessage[] = [];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    ...(supports === undefined ? {} : { supportsNotFetched: () => supports }),
    listAgents: () => [],
    getAgent: () => null,
    runtime: {
      async listUsageReports() {
        return [
          {
            id: "manual:account",
            sourceId: "manual",
            sourceLabel: "Manual",
            account: {},
            fetchedAt: "2026-01-01T00:00:00.000Z",
            refresh: "manual" as const,
            report: { status: "not_fetched" as const },
          },
          reportEntry("fixture:available"),
        ];
      },
      async listLegacyUsage() {
        return { fetchedAt: "2026-01-01T00:00:00.000Z", providers: [] };
      },
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "manual" });
  const response = emitted[0] as Extract<
    SessionOutboundMessage,
    { type: "usage.list_reports.response" }
  >;
  const byId = new Map(response.payload.reports.map((entry) => [entry.id, entry.report]));
  expect(byId.get("manual:account")).toMatchObject({ status, windows: [] });
  // A report with a real outcome is never rewritten.
  expect(byId.get("fixture:available")).toMatchObject({ status: "available" });
});

test("serializes unavailable usage with windows for previous clients", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    listAgents: () => [],
    getAgent: () => null,
    runtime: {
      async listUsageReports() {
        return [
          {
            id: "fixture:legacy",
            sourceId: "fixture",
            sourceLabel: "Fixture",
            account: {},
            fetchedAt: "2026-01-01T00:00:00.000Z",
            report: {
              status: "unavailable" as const,
              problem: { kind: "no_quota" as const, detail: "No quota" },
            },
          },
        ];
      },
      async listLegacyUsage() {
        return { fetchedAt: "2026-01-01T00:00:00.000Z", providers: [] };
      },
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "legacy" });
  expect(emitted[0]).toMatchObject({
    payload: {
      reports: [
        {
          report: {
            status: "unavailable",
            windows: [],
            error: "No quota",
            problem: { kind: "no_quota" },
          },
        },
      ],
    },
  });
});

test("composes host-owned usage with plugin projections for legacy clients", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const host = {
    providerId: "amble-ai",
    displayName: "Amble AI",
    status: "available",
    windows: [],
    balances: [],
  } as import("@getpaseo/protocol/messages").ProviderUsage;
  const plugin = { ...host, providerId: "fixture", displayName: "Fixture" };
  const secondAccount = { ...plugin, planLabel: "Second account" };
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    listAgents: () => [],
    getAgent: () => null,
    legacyUsage: { listUsage: async () => ({ fetchedAt: "host", providers: [host] }) },
    runtime: {
      listUsageReports: async () => [],
      listLegacyUsage: async () => ({
        fetchedAt: "plugin",
        providers: [host, plugin, secondAccount],
      }),
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleLegacyList({ type: "provider.usage.list.request", requestId: "composed" });
  expect(emitted[0]).toMatchObject({
    type: "provider.usage.list.response",
    payload: { fetchedAt: "host", providers: [host, plugin, secondAccount] },
  });
});

test("serializes owner-visible saved reports only after merging modern usage", async () => {
  const emit = vi.fn();
  const saved = {
    id: "saved-connection:key",
    sourceId: "codex",
    sourceLabel: "Codex",
    account: { label: "Named API key" },
    fetchedAt: "2026-10-02T00:00:00Z",
    report: {
      status: "unavailable" as const,
      problem: { kind: "no_quota" as const, detail: "Usage is not reported" },
    },
  };
  const usage = new UsageSession({
    emit,
    canManage: () => true,
    listSavedUsage: async () => [saved],
    listAgents: () => [],
    getAgent: () => null,
    runtime: {
      listUsageReports: async () => [],
      resolveUsageReference: async () => null,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
    logger: pino({ level: "silent" }),
  });
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "owner" });
  expect(emit).toHaveBeenCalledWith({
    type: "usage.list_reports.response",
    payload: {
      requestId: "owner",
      reports: [
        { ...saved, report: { ...saved.report, windows: [], error: "Usage is not reported" } },
      ],
    },
  });
});

test("request failures terminate with an error response and no updates", async () => {
  const emitted: SessionOutboundMessage[] = [];
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    logger: pino({ level: "silent" }),
  });
  await usage.handleListReports({ type: "usage.list_reports.request", requestId: "failed" });
  expect(emitted).toEqual([
    {
      type: "rpc_error",
      payload: {
        requestId: "failed",
        requestType: "usage.list_reports.request",
        code: "usage_list_reports_failed",
        error: "Plugin runtime is unavailable",
      },
    },
  ]);
});

test("a modern session scope streams its reports without global identity discovery or saved-account leakage", async () => {
  const entry = reportEntry("fixture:session");
  const emitted: SessionOutboundMessage[] = [];
  const listAgents = vi.fn(() => []);
  const resolveUsageReference = vi.fn(async () => null);
  const listSavedUsage = vi.fn(async () => [reportEntry("fixture:unrelated")]);
  const listUsageReports = vi.fn(
    async (options: import("../../plugins/usage-sources/index.js").ListUsageReportsOptions) => {
      options.onReport?.(entry);
      return [entry];
    },
  );
  const usage = new UsageSession({
    emit: (message) => emitted.push(message),
    logger: pino({ level: "silent" }),
    canManage: () => true,
    listSavedUsage,
    listAgents,
    getAgent: () => ({
      session: {
        usageSession: () => ({ provider: "codex", env: {}, sessionKey: "launch" }),
      } as AgentSession,
    }),
    runtime: {
      listUsageReports,
      resolveUsageReference,
      listLegacyUsage: async () => ({ fetchedAt: "", providers: [] }),
    },
  });
  await usage.handleListReports({
    type: "usage.list_reports.request",
    requestId: "session",
    agentId: "agent",
    stream: true,
  });
  expect(listAgents).not.toHaveBeenCalled();
  expect(resolveUsageReference).not.toHaveBeenCalled();
  expect(listUsageReports).toHaveBeenCalledExactlyOnceWith({
    agentId: "agent",
    forceRefresh: undefined,
    onReport: expect.any(Function),
  });
  expect(listSavedUsage).toHaveBeenCalledExactlyOnceWith({
    reportIds: [entry.id],
    forceRefresh: undefined,
    existingReports: [entry],
  });
  expect(emitted).toEqual([
    { type: "usage.list_reports.update", payload: { requestId: "session", report: entry } },
    { type: "usage.list_reports.response", payload: { requestId: "session", reports: [entry] } },
  ]);
});

test.each([false, true])(
  "timing callbacks preserve exact Usage response bytes (provider failure=%s)",
  async (fail) => {
    const responses: string[] = [];
    const phases: string[] = [];
    let calls = 0;
    for (const instrumented of [false, true]) {
      const emitted: SessionOutboundMessage[] = [];
      const usage = new UsageSession({
        emit: (message) => emitted.push(message),
        markPhase: instrumented ? (phase) => phases.push(phase) : undefined,
        listAgents: () => [],
        getAgent: () => null,
        runtime: {
          listUsageReports: async () => {
            calls++;
            if (fail) throw new Error("fixture unavailable");
            return [reportEntry("fixture:stable")];
          },
          resolveUsageReference: async () => null,
          listLegacyUsage: async () => ({ fetchedAt: "fixed", providers: [] }),
        },
        logger: pino({ level: "silent" }),
      });
      await usage.handleListReports({
        type: "usage.list_reports.request",
        requestId: "stable",
        reportIds: ["fixture:stable"],
      });
      responses.push(JSON.stringify(emitted));
    }
    expect(responses[1]).toBe(responses[0]);
    expect(calls).toBe(2);
    expect(phases).toEqual(
      fail
        ? ["lookup", "provider", "serialize"]
        : ["lookup", "provider", "saved_usage", "serialize"],
    );
  },
);

test.each([false, true])(
  "throwing timing observers preserve Usage responses and original failures (%s)",
  async (fail) => {
    const responses: string[] = [];
    const originalError = new Error("original provider failure");
    for (const brokenObserver of [false, true]) {
      const emitted: SessionOutboundMessage[] = [];
      const provider = vi.fn(async () => {
        if (fail) throw originalError;
        return [reportEntry("fixture:stable")];
      });
      const usage = new UsageSession({
        emit: (message) => emitted.push(message),
        logger: pino({ level: "silent" }),
        markPhase: brokenObserver
          ? () => {
              throw new Error("diagnostic sink failed");
            }
          : undefined,
        listAgents: () => [],
        getAgent: () => null,
        runtime: {
          listUsageReports: provider,
          resolveUsageReference: async () => null,
          listLegacyUsage: async () => ({ fetchedAt: "fixed", providers: [] }),
        },
      });
      const errorSpy = vi.spyOn(
        usage as unknown as { emitError(...args: unknown[]): void },
        "emitError",
      );
      await usage.handleListReports({
        type: "usage.list_reports.request",
        requestId: "fixed",
        reportIds: ["fixture:stable"],
      });
      expect(provider).toHaveBeenCalledTimes(1);
      expect(emitted).toHaveLength(1);
      expect(errorSpy).toHaveBeenCalledTimes(fail ? 1 : 0);
      if (fail) expect(errorSpy.mock.calls[0]?.[1]).toBe(originalError);
      responses.push(JSON.stringify(emitted));
    }
    expect(responses[1]).toBe(responses[0]);
  },
);
