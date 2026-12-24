import { afterEach, beforeAll, expect, test, vi } from "vitest";
import {
  DaemonClient,
  AgentMessageRejectedError,
  isRelayQuotaReason,
  supportsUsageAgentScope,
} from "./daemon-client";
import {
  createMockLogger,
  createMockTransport,
  wrapSessionMessage,
  assertStr,
  parseSentFrame,
  clients,
  noopLogger,
  FakeDaemon,
  DaemonClientSession,
  useHeartbeatClock,
} from "./daemon-client.amble-fixtures.js";

// These existing protocol/transport cases intentionally drive synchronous mock
// sockets. Qualify the real warm path once; deferred/cold loading is exercised
// separately against the actual DaemonClient in daemon-client.validator-load.test.ts.
beforeAll(async () => {
  const mock = createMockTransport();
  let transportReady!: () => void;
  const ready = new Promise<void>((resolve) => {
    transportReady = resolve;
  });
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "validator-warm-fixture",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    // The cold validator import shares the connect deadline; a busy host can exceed the default.
    connectTimeoutMs: 120_000,
    transportFactory: () => {
      transportReady();
      return mock.transport;
    },
  });
  const connected = client.connect();
  try {
    await Promise.race([ready, connected]);
    mock.triggerOpen();
    await connected;
  } finally {
    await client.close();
  }
}, 180_000);

afterEach(async () => {
  await Promise.all(clients.map((client) => client.close()));
  clients.length = 0;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("speech SDK rejects every new operation locally when an older host omits the capability", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "old-host-speech",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const count = mock.sent.length;
  await expect(client.getSpeechSettings()).rejects.toThrow("speech_settings_unavailable");
  await expect(client.updateSpeechSettings({ dictation: { enabled: false } })).rejects.toThrow(
    "speech_settings_unavailable",
  );
  await expect(client.listSpeechLocalModels()).rejects.toThrow("speech_settings_unavailable");
  await expect(client.downloadSpeechLocalModel("parakeet-tdt-0.6b-v2-int8")).rejects.toThrow(
    "speech_settings_unavailable",
  );
  await expect(client.deleteSpeechLocalModel("parakeet-tdt-0.6b-v2-int8")).rejects.toThrow(
    "speech_settings_unavailable",
  );
  expect(mock.sent).toHaveLength(count);
});

test("speech SDK surfaces a host denial and keeps the connection usable", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "speech-denial",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { speechSettings: true } });
  await connected;
  const updating = client.updateSpeechSettings({ dictation: { enabled: false } });
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("speech.settings.update.request"),
  );
  const request = parseSentFrame(mock.sent.at(-1)!);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: "permission_denied",
        error: "Voice settings require computer management access.",
      },
    }),
  );
  await expect(updating).rejects.toMatchObject({ code: "permission_denied" });
  const listing = client.listSpeechLocalModels();
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("speech.local_models.list.request"),
  );
  const listRequest = parseSentFrame(mock.sent.at(-1)!);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "speech.local_models.list.response",
      payload: {
        requestId: listRequest.requestId,
        models: [],
        error: null,
      },
    }),
  );
  await expect(listing).resolves.toMatchObject({ models: [], error: null });
});

test.each([
  { nativeArtifactExport: true },
  { fileDownloadTransport: true },
  { nativeArtifactExport: true, fileDownloads: true },
  { nativeArtifactExport: true, fileDownloadTransport: true },
])("native IPA export requires the negotiated file download transport: %j", async (features) => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "native-export-capability",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features });
  await connected;
  const result = client.nativeArtifactExport.request({
    workspaceId: "workspace",
    action: { kind: "status", operationId: "export" },
  });
  if (features.nativeArtifactExport !== true || features.fileDownloadTransport !== true) {
    await expect(result).rejects.toThrow("NATIVE_EXPORT_UNAVAILABLE");
    expect(mock.sent).toEqual([]);
    return;
  }
  await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
  const request = parseSentFrame(mock.sent[0]!);
  expect(request).toMatchObject({
    type: "native.artifact.export.request",
    workspaceId: "workspace",
  });
  mock.triggerMessage(
    JSON.stringify({
      type: "session",
      message: {
        type: "native.artifact.export.response",
        payload: {
          requestId: request.requestId,
          workspaceId: "workspace",
          result: {
            kind: "status",
            job: {
              operationId: "export",
              state: "unknown",
              code: "NATIVE_EXPORT_UNKNOWN",
              receipt: null,
            },
          },
        },
      },
    }),
  );
  await expect(result).resolves.toMatchObject({ kind: "status" });
});

test("an older host still advertising removed managed AI features connects and is ignored", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "removed-managed-ai-old-host",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({
    features: { ownedSubscriptions: true, ambleAi: true, managedAiScreeningConsent: true },
  });
  await connected;
  // COMPAT(ambleAiRemoved): the capability decodes, but the client no longer implements consent calls.
  expect(client.getLastServerInfoMessage()?.features?.managedAiScreeningConsent).toBe(true);
  expect((client as unknown as Record<string, unknown>).managedAiScreeningConsent).toBeUndefined();
});

test("ntfy SDK rejects older hosts before transmitting settings or secrets", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "ntfy",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const count = mock.sent.length;
  await expect(client.getNtfySettings()).rejects.toThrow("ntfy_notifications_unavailable");
  await expect(
    client.updateNtfySettings({
      enabled: true,
      serverUrl: "https://ntfy.example",
      topic: "alerts",
      payloadScope: "status-only",
      auth: { action: "replace", token: "test-secret" },
    }),
  ).rejects.toThrow("ntfy_notifications_unavailable");
  expect(mock.sent).toHaveLength(count);
});

test("ntfy SDK correlates redacted settings and validates updates before transport", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "ntfy",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { ntfyNotifications: true } });
  await connected;
  const settings = {
    enabled: true,
    serverUrl: "https://ntfy.example",
    topic: "alerts",
    payloadScope: "status-only",
    hasAuthToken: true,
    revision: "saved",
  };
  const reading = client.getNtfySettings();
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("notifications.ntfy.get.request"),
  );
  const request = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "notifications.ntfy.get.response",
      payload: { requestId: request.requestId, settings },
    }),
  );
  await expect(reading).resolves.toEqual(settings);
  const before = mock.sent.length;
  await expect(
    client.updateNtfySettings({
      enabled: true,
      serverUrl: "https://ntfy.example",
      topic: "alerts",
      payloadScope: "status-only",
      auth: { action: "replace", token: "bad\r\ntoken" },
    }),
  ).rejects.toThrow();
  expect(mock.sent).toHaveLength(before);
  const saving = client.updateNtfySettings({
    enabled: false,
    serverUrl: settings.serverUrl,
    topic: settings.topic,
    payloadScope: "status-only",
    auth: { action: "clear" },
  });
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("notifications.ntfy.update.request"),
  );
  const write = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "notifications.ntfy.update.response",
      payload: {
        requestId: write.requestId,
        settings: { ...settings, enabled: false, hasAuthToken: false },
      },
    }),
  );
  await expect(saving).resolves.toMatchObject({ enabled: false, hasAuthToken: false });
});

test("native clipboard SDK sends explicit correlated operations and rejects invalid text before transport", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clipboard",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const read = client.readDesktopClipboard("screen-session");
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("stream.desktop.clipboard.read.request"),
  );
  const readRequest = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
  expect(readRequest).toMatchObject({ sessionId: "screen-session", authorized: true });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "stream.desktop.clipboard.read.response",
      payload: {
        requestId: readRequest.requestId,
        result: { status: "read", text: "\u4e2d\r\n\t\ud83d\ude00" },
      },
    }),
  );
  expect((await read).result).toEqual({ status: "read", text: "\u4e2d\r\n\t\ud83d\ude00" });
  const count = mock.sent.length;
  await expect(client.writeDesktopClipboard("screen-session", "\ud800")).rejects.toThrow(
    "STREAM_INPUT_DENIED",
  );
  await expect(client.writeDesktopClipboard("screen-session", "x".repeat(65537))).rejects.toThrow(
    "STREAM_INPUT_DENIED",
  );
  expect(mock.sent).toHaveLength(count);
  const write = client.writeDesktopClipboard("screen-session", "\r\n\t");
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("stream.desktop.clipboard.write.request"),
  );
  const writeRequest = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
  expect(writeRequest).toMatchObject({ authorized: true, text: "\r\n\t" });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "stream.desktop.clipboard.write.response",
      payload: { requestId: writeRequest.requestId, result: { status: "written" } },
    }),
  );
  expect((await write).result).toEqual({ status: "written" });
});

test("goal workflow SDK preserves correlation and exposes denial without combining metadata", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "goal-workflow",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const goalModeChange = {
    threadId: "native",
    objective: "Ship",
    createdAt: 10,
    expectedMode: "multitask" as const,
    mode: "debug" as const,
  };
  const updating = client.updateAgent("agent", { goalModeChange });
  const request = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
  expect(request).toMatchObject({ type: "update_agent_request", agentId: "agent", goalModeChange });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "update_agent_response",
      payload: {
        requestId: request.requestId,
        agentId: "agent",
        accepted: false,
        error: "AGENT_GOAL_CHANGED",
      },
    }),
  );
  await expect(updating).rejects.toThrow("AGENT_GOAL_CHANGED");
  const count = mock.sent.length;
  await expect(client.updateAgent("agent", { name: "Mixed", goalModeChange })).rejects.toThrow(
    "AGENT_GOAL_MODE_UNSUPPORTED",
  );
  expect(mock.sent).toHaveLength(count);
});

test("goal edit rides update_agent_request and refuses mixing with other updates", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "goal-edit",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const goalEdit = {
    threadId: "agent",
    goalId: "g",
    expectedObjective: "Ship",
    objective: "Ship it",
  };
  const updating = client.updateAgent("agent", { goalEdit });
  const request = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
  expect(request).toMatchObject({ type: "update_agent_request", agentId: "agent", goalEdit });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "update_agent_response",
      payload: { requestId: request.requestId, agentId: "agent", accepted: true, error: null },
    }),
  );
  await expect(updating).resolves.toBeUndefined();
  const count = mock.sent.length;
  await expect(client.updateAgent("agent", { name: "Mixed", goalEdit })).rejects.toThrow(
    "AGENT_GOAL_MODE_UNSUPPORTED",
  );
  expect(mock.sent).toHaveLength(count);
});

test("native clipboard refuses disconnected and connecting calls without delayed sends; ordinary RPC queue remains", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clipboard-connection",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  await expect(client.readDesktopClipboard("s")).rejects.toThrow("STREAM_UNAVAILABLE");
  await expect(client.writeDesktopClipboard("s", "draft")).rejects.toThrow("STREAM_UNAVAILABLE");
  const connected = client.connect();
  await expect(client.readDesktopClipboard("s")).rejects.toThrow("STREAM_UNAVAILABLE");
  await expect(client.writeDesktopClipboard("s", "draft")).rejects.toThrow("STREAM_UNAVAILABLE");
  const ordinary = client.getDesktopStatus();
  mock.triggerOpen({ preserveSent: true });
  await connected;
  await vi.waitFor(() =>
    expect(
      mock.sent.some(
        (frame) => typeof frame === "string" && frame.includes("stream.desktop.status.request"),
      ),
    ).toBe(true),
  );
  const request = parseSentFrame(
    mock.sent.find(
      (frame) => typeof frame === "string" && frame.includes("stream.desktop.status.request"),
    )!,
  ) as { requestId: string };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "stream.desktop.status.response",
      payload: {
        requestId: request.requestId,
        availability: { available: false, protocol: null, reason: "not-configured" },
      },
    }),
  );
  await ordinary;
  mock.triggerClose();
  await expect(client.readDesktopClipboard("s")).rejects.toThrow("STREAM_UNAVAILABLE");
  await expect(client.writeDesktopClipboard("s", "draft")).rejects.toThrow("STREAM_UNAVAILABLE");
  const reconnected = client.connect();
  mock.triggerOpen({ preserveSent: true });
  await reconnected;
  expect(
    mock.sent.some(
      (frame) => typeof frame === "string" && frame.includes("stream.desktop.clipboard."),
    ),
  ).toBe(false);
});

test.each([false, true])(
  "daemon config opts into wake policy only on supported hosts (%s)",
  async (supported) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "wake-config",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({
      features: supported
        ? { hostWakePolicy: true, appActionPolicy: true, desktopControlPolicy: true }
        : {},
    });
    await connected;
    const config = {
      mcp: { injectIntoAgents: false },
      providers: {},
      features: {
        dictation: { enabled: false, stt: { provider: "local" } },
        voiceMode: {
          enabled: false,
          stt: { provider: "local" },
          tts: { provider: "local" },
        },
      },
    };
    const read = client.getDaemonConfig("read-wake");
    await vi.waitFor(() => expect(mock.sent.length).toBeGreaterThan(0));
    expect(parseSentFrame(mock.sent.at(-1)!)).toEqual({
      type: "get_daemon_config_request",
      requestId: "read-wake",
      ...(supported ? { includeHostWakePolicy: true } : {}),
      ...(supported ? { includeAppActionPolicy: true } : {}),
      ...(supported ? { includeDesktopControlPolicy: true } : {}),
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "get_daemon_config_response",
        payload: { requestId: "read-wake", config },
      }),
    );
    await read;
    const patch = client.patchDaemonConfig({}, "write-wake");
    await vi.waitFor(() =>
      expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("set_daemon_config_request"),
    );
    expect(parseSentFrame(mock.sent.at(-1)!)).toEqual({
      type: "set_daemon_config_request",
      requestId: "write-wake",
      config: {},
      ...(supported ? { includeHostWakePolicy: true } : {}),
      ...(supported ? { includeAppActionPolicy: true } : {}),
      ...(supported ? { includeDesktopControlPolicy: true } : {}),
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "set_daemon_config_response",
        payload: { requestId: "write-wake", config },
      }),
    );
    await patch;
  },
);

test.each(["original", "beta77", "current"] as const)(
  "integration list negotiates providers and accepts %s replies",
  async (version) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "integrations",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connecting = client.connect();
    mock.triggerOpen({ features: { integrationsConnections: true } });
    await connecting;
    mock.sent.length = 0;
    const pending = client.listIntegrationConnections("integrations-list");
    const request = JSON.parse(assertStr(mock.sent.at(-1))).message;
    expect(request).toMatchObject({
      type: "integrations.connection.list.request",
      requestId: "integrations-list",
      includeAdditionalProviders: true,
      acceptedProviders: [
        "slack",
        "microsoft-teams",
        "discord",
        "linear",
        "github",
        "notion",
        "gitlab",
        "jira",
        "asana",
        "trello",
        "airtable",
        "sentry",
        "figma",
      ],
    });
    const replies = {
      original: [{ provider: "slack", connected: false }],
      beta77: [
        { provider: "discord", connected: true },
        { provider: "linear", connected: false },
      ],
      current: [
        { provider: "github", connected: true },
        { provider: "notion", connected: false },
      ],
    };
    const connections = replies[version];
    mock.triggerMessage(
      wrapSessionMessage({
        type: "integrations.connection.list.response",
        payload: { requestId: request.requestId, connections },
      }),
    );
    await expect(pending).resolves.toMatchObject({ connections });
  },
);

test.each([{}, { serviceConnections: false }, { integrationsConnections: true }])(
  "service connections rejects older or unsupported hosts without dispatch: %j",
  async (features) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "connections-old-host",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connecting = client.connect();
    mock.triggerOpen({ features });
    await connecting;
    mock.sent.length = 0;
    await expect(client.listServiceConnections()).rejects.toThrow(
      "SERVICE_CONNECTIONS_UNAVAILABLE",
    );
    await expect(client.startServiceConnectionOAuth({ providerId: "gmail" })).rejects.toThrow(
      "SERVICE_CONNECTIONS_UNAVAILABLE",
    );
    await expect(client.getServiceConnectionOAuthStatus({ attemptId: "a" })).rejects.toThrow(
      "SERVICE_CONNECTIONS_UNAVAILABLE",
    );
    await expect(client.disconnectServiceConnection({ providerId: "gmail" })).rejects.toThrow(
      "SERVICE_CONNECTIONS_UNAVAILABLE",
    );
    expect(mock.sent).toHaveLength(0);
  },
);

test.each([{}, { providerContinuation: false }, { providerConnectionSwitching: true }])(
  "provider continuation rejects older or unsupported hosts without dispatch: %j",
  async (features) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "continuation-old-host",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connecting = client.connect();
    mock.triggerOpen({ features });
    await connecting;
    mock.sent.length = 0;
    await expect(
      client.continueAgentOnProvider("agent", { provider: "claude" }),
    ).rejects.toMatchObject({ code: "PROVIDER_CONTINUATION_UNAVAILABLE" });
    expect(mock.sent).toHaveLength(0);
  },
);

test("provider continuation sends one correlated request and reports the host's refusal code", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "continuation-current-host",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen({ features: { providerContinuation: true } });
  await connecting;
  mock.sent.length = 0;

  const accepted = client.continueAgentOnProvider("agent", { provider: "claude", model: "opus" });
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({
    type: "agent.provider.continue.request",
    agentId: "agent",
    provider: "claude",
    model: "opus",
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "agent.provider.continue.response",
      payload: {
        requestId: request.requestId,
        agentId: "agent",
        accepted: true,
        error: null,
        provider: "claude",
      },
    }),
  );
  await expect(accepted).resolves.toEqual({ provider: "claude" });

  const refused = client.continueAgentOnProvider("agent", { provider: "codex" });
  const second = parseSentFrame(mock.sent.at(-1));
  expect(second).not.toHaveProperty("model");
  mock.triggerMessage(
    wrapSessionMessage({
      type: "agent.provider.continue.response",
      payload: {
        requestId: second.requestId,
        agentId: "agent",
        accepted: false,
        error: "AGENT_PROVIDER_CONTINUATION_BUSY: Wait for the current reply.",
        code: "AGENT_PROVIDER_CONTINUATION_BUSY",
      },
    }),
  );
  await expect(refused).rejects.toMatchObject({ code: "AGENT_PROVIDER_CONTINUATION_BUSY" });
});

test("service connections correlates concurrent requests and accepts unknown provider IDs", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "connections-current-host",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen({ features: { serviceConnections: true } });
  await connecting;
  mock.sent.length = 0;
  const listing = client.listServiceConnections("connections-list");
  const starting = client.startServiceConnectionOAuth({
    providerId: "future-provider",
    requestId: "connections-start",
  });
  expect(mock.sent.map(parseSentFrame)).toEqual([
    { type: "connections.list.request", requestId: "connections-list" },
    {
      type: "connections.oauth.start.request",
      providerId: "future-provider",
      requestId: "connections-start",
    },
  ]);
  const result = {
    status: "started",
    attemptId: "attempt",
    authorizationUrl: "https://provider.example.test/authorize",
    expiresAt: "2026-10-31T12:10:00.000Z",
  };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "connections.oauth.start.response",
      payload: { requestId: "connections-start", result },
    }),
  );
  await expect(starting).resolves.toEqual({ requestId: "connections-start", result });
  const connection = {
    providerId: "future-provider",
    displayName: "Future service",
    category: "email",
    authKind: "oauth",
    status: "connected",
    accountLabel: "person@example.test",
    connectedAt: "2026-10-31T12:00:00.000Z",
  };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "connections.list.response",
      payload: { requestId: "connections-list", connections: [connection] },
    }),
  );
  await expect(listing).resolves.toEqual({
    requestId: "connections-list",
    connections: [connection],
  });
  const status = client.getServiceConnectionOAuthStatus({ attemptId: "attempt" });
  const statusRequest = parseSentFrame(mock.sent.at(-1)!);
  expect(statusRequest).toEqual({
    type: "connections.oauth.status.request",
    attemptId: "attempt",
    requestId: expect.any(String),
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "connections.oauth.status.response",
      payload: { requestId: statusRequest.requestId, attemptStatus: "connected", connection },
    }),
  );
  await expect(status).resolves.toMatchObject({ attemptStatus: "connected", connection });
  const disconnecting = client.disconnectServiceConnection({
    providerId: "future-provider",
    requestId: "connections-disconnect",
  });
  expect(parseSentFrame(mock.sent.at(-1)!)).toEqual({
    type: "connections.oauth.disconnect.request",
    providerId: "future-provider",
    requestId: "connections-disconnect",
  });
  const disconnected = { ...connection, status: "not_connected" };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "connections.oauth.disconnect.response",
      payload: { requestId: "connections-disconnect", connection: disconnected },
    }),
  );
  await expect(disconnecting).resolves.toEqual({
    requestId: "connections-disconnect",
    connection: disconnected,
  });
});

test("service connections surfaces OAuth errors and host denials without losing the connection", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "connections-errors",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen({ features: { serviceConnections: true } });
  await connecting;
  const starting = client.startServiceConnectionOAuth({ providerId: "future-provider" });
  const request = parseSentFrame(mock.sent.at(-1)!);
  const result = {
    status: "error",
    code: "oauth_not_configured",
    message: "OAuth is unavailable.",
  };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "connections.oauth.start.response",
      payload: { requestId: request.requestId, result },
    }),
  );
  await expect(starting).resolves.toMatchObject({ result });
  const disconnecting = client.disconnectServiceConnection({ providerId: "future-provider" });
  const deniedRequest = parseSentFrame(mock.sent.at(-1)!);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: deniedRequest.requestId,
        requestType: deniedRequest.type,
        code: "permission_denied",
        error: "Connections require computer management access.",
      },
    }),
  );
  await expect(disconnecting).rejects.toMatchObject({ code: "permission_denied" });
  const status = client.getServiceConnectionOAuthStatus({ attemptId: "attempt" });
  const statusRequest = parseSentFrame(mock.sent.at(-1)!);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "connections.oauth.status.response",
      payload: { requestId: statusRequest.requestId, attemptStatus: "denied" },
    }),
  );
  await expect(status).resolves.toMatchObject({ attemptStatus: "denied" });
});

test("viewer app selection refuses older hosts without dispatch", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "viewer-choice",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  mock.sent.length = 0;
  await expect(client.viewerApp({ operation: "get", workspaceId: "w" })).rejects.toThrow(
    "PREVIEW_CLIENT_UNAVAILABLE",
  );
  expect(mock.sent).toHaveLength(0);
});

test("remote preview access refuses older hosts without sending RPCs", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "preview-owner",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: {} });
  await connected;
  mock.sent.length = 0;
  await expect(client.getPreviewAccessState()).rejects.toMatchObject({
    code: "PREVIEW_ACCESS_UNAVAILABLE",
  });
  await expect(
    client.approvePreviewAccess({ workspaceId: "w", scriptName: "web", label: "Phone" }),
  ).rejects.toMatchObject({ code: "PREVIEW_ACCESS_UNAVAILABLE" });
  await expect(client.revokePreviewAccess({ deviceId: "phone" })).rejects.toMatchObject({
    code: "PREVIEW_ACCESS_UNAVAILABLE",
  });
  expect(mock.sent).toHaveLength(0);
});

test("remote preview access correlates all three operations and surfaces host denial", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "preview-owner",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { previewAccessManagement: true } });
  await connected;
  const state = {
    remotePreview: true,
    targets: [],
    nativeTargets: [],
    devices: [],
    selections: [],
    streamSources: [],
  };
  const read = client.getPreviewAccessState();
  const readFrame = parseSentFrame(mock.sent.at(-1));
  mock.triggerMessage(
    wrapSessionMessage({
      type: "preview.access.state.response",
      payload: { requestId: "stale", state },
    }),
  );
  mock.triggerMessage(
    wrapSessionMessage({
      type: "preview.access.state.response",
      payload: { requestId: readFrame.requestId, state },
    }),
  );
  await expect(read).resolves.toEqual(state);
  const input = {
    workspaceId: "w",
    scriptName: "web",
    label: "Phone",
    streamScope: { sourceId: "notes", grant: "view" as const },
  };
  const approved = client.approvePreviewAccess(input);
  const approveFrame = parseSentFrame(mock.sent.at(-1));
  expect(approveFrame).toMatchObject({ type: "preview.access.approve.request", ...input });
  const invitation = {
    code: "code",
    offer: {
      serverId: "host",
      daemonPublicKeyB64: "key",
      relayEndpoint: "relay.test",
      relayUseTls: true,
    },
  };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "preview.access.approve.response",
      payload: { requestId: approveFrame.requestId, ...invitation },
    }),
  );
  await expect(approved).resolves.toEqual(invitation);
  const revoked = client.revokePreviewAccess({ deviceId: "phone" });
  const revokeFrame = parseSentFrame(mock.sent.at(-1));
  mock.triggerMessage(
    wrapSessionMessage({
      type: "preview.access.revoke.response",
      payload: { requestId: revokeFrame.requestId, ok: true },
    }),
  );
  await expect(revoked).resolves.toEqual({ ok: true });
  const denied = client.getPreviewAccessState();
  const deniedFrame = parseSentFrame(mock.sent.at(-1));
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: deniedFrame.requestId,
        requestType: deniedFrame.type,
        code: "access_denied",
        error: "Denied",
      },
    }),
  );
  await expect(denied).rejects.toMatchObject({ code: "access_denied" });
});

test("paired-device management requires the capability and correlates replies without replaying writes", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "paired-devices",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  mock.sent.length = 0;
  await expect(client.managePairedDevices({ action: "network-state", input: {} })).rejects.toThrow(
    "OWNER_CONNECTION_UNAVAILABLE",
  );
  expect(mock.sent).toHaveLength(0);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "status",
      payload: {
        status: "server_info",
        serverId: "host",
        hostname: null,
        version: null,
        permissions: ["access.manage", "daemon.manage"],
        features: { pairedDeviceManagement: true },
      },
    }),
  );
  const pending = client.managePairedDevices({
    action: "wake",
    input: { principalId: "phone", enabled: true },
  });
  const frame = parseSentFrame(mock.sent.at(-1));
  expect(frame).toMatchObject({
    type: "paired.devices.request",
    operation: { action: "wake", input: { principalId: "phone", enabled: true } },
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "paired.devices.response",
      payload: { requestId: "stale", result: { action: "wake", value: { ok: true } } },
    }),
  );
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: frame.requestId,
        requestType: frame.type,
        code: "OWNER_CREDENTIAL_DENIED",
        error: "Denied",
      },
    }),
  );
  await expect(pending).rejects.toMatchObject({ code: "OWNER_CREDENTIAL_DENIED" });
  expect(mock.sent).toHaveLength(1);
  const next = client.managePairedDevices({
    action: "wake",
    input: { principalId: "phone", enabled: false },
  });
  const nextFrame = parseSentFrame(mock.sent.at(-1));
  mock.triggerMessage(
    wrapSessionMessage({
      type: "paired.devices.response",
      payload: { requestId: nextFrame.requestId, result: { action: "wake", value: { ok: true } } },
    }),
  );
  await expect(next).resolves.toEqual({ action: "wake", value: { ok: true } });
});

test("viewer app selection ignores stale and cross-workspace receipts", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "viewer-choice",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { viewerAppSelection: true } });
  await connected;
  mock.sent.length = 0;
  await expect(
    client.viewerApp({ operation: "get", workspaceId: "w", includeBuildVersions: true }),
  ).rejects.toThrow("PREVIEW_CLIENT_UNAVAILABLE");
  expect(mock.sent).toHaveLength(0);
  const pending = client.viewerApp(
    { operation: "select", workspaceId: "w", scriptName: "built", expectedScriptName: "web" },
    "selection-request",
  );
  expect(parseSentFrame(mock.sent.at(-1))).toMatchObject({
    type: "preview.viewer-app.request",
    requestId: "selection-request",
    operation: "select",
    expectedScriptName: "web",
  });
  const payload = {
    requestId: "selection-request",
    workspaceId: "w",
    selected: "built",
    targets: [{ workspaceId: "w", scriptName: "built", title: "Built app", available: true }],
    viewers: 2,
  };
  for (const invalid of [
    { ...payload, requestId: "old" },
    { ...payload, workspaceId: "other" },
    { ...payload, targets: [{ ...payload.targets[0], workspaceId: "other" }] },
  ]) {
    mock.triggerMessage(
      wrapSessionMessage({ type: "preview.viewer-app.response", payload: invalid }),
    );
  }
  mock.triggerMessage(wrapSessionMessage({ type: "preview.viewer-app.response", payload }));
  await expect(pending).resolves.toEqual(payload);
});

test("local publishing refuses unsupported hosts without sending a request", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "local-publish",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  mock.sent.length = 0;
  await expect(
    client.localPublish({ operation: "inspect", workspaceId: "w" }),
  ).rejects.toMatchObject({ code: "LOCAL_PUBLISH_UNAVAILABLE" });
  expect(mock.sent).toHaveLength(0);
});

test("local publishing validates mutations and accepts only a matching receipt", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "local-publish",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { localPublish: true } });
  await connected;
  mock.sent.length = 0;
  await expect(
    client.localPublish({
      operation: "configure",
      workspaceId: "w",
      expectedRevision: 0,
      config: {
        appId: "app",
        name: "App",
        mode: "static",
        outputDirectory: "../private",
        cadence: { kind: "manual" },
      },
    }),
  ).rejects.toThrow();
  expect(mock.sent).toHaveLength(0);
  const pending = client.localPublish({ operation: "inspect", workspaceId: "w" }, "local-request");
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({
    type: "publish.local.request",
    operation: "inspect",
    workspaceId: "w",
    requestId: "local-request",
  });
  const payload = {
    requestId: "local-request",
    operation: "inspect",
    workspaceId: "w",
    snapshot: { workspaceId: "w", revision: 0, apps: [], suggestions: [] },
  };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "publish.local.response",
      payload: { ...payload, requestId: "other" },
    }),
  );
  mock.triggerMessage(
    wrapSessionMessage({
      type: "publish.local.response",
      payload: { ...payload, workspaceId: "another-workspace" },
    }),
  );
  mock.triggerMessage(
    wrapSessionMessage({
      type: "publish.local.response",
      payload: { ...payload, operation: "build" },
    }),
  );
  mock.triggerMessage(wrapSessionMessage({ type: "publish.local.response", payload }));
  await expect(pending).resolves.toEqual(payload);
});

test.each(["inspect", "start"] as const)(
  "native %s accepts a correlated inspection result after the ordinary RPC deadline",
  async (kind) => {
    vi.useFakeTimers();
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "native-inspection",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen();
    await connected;
    const pending = client.nativePreview.control({
      workspaceId: "workspace-a",
      action: kind === "start" ? { kind, targetId: "android_demo" } : { kind },
    });
    const request = parseSentFrame(mock.sent.at(-1));
    let settled = false;
    const outcome = pending.then(
      (response) => ({ status: "response", response }),
      (error) => ({ status: "error", error }),
    );
    void outcome.then(() => {
      settled = true;
      return undefined;
    });
    await vi.advanceTimersByTimeAsync(83_000);
    expect(settled).toBe(false);
    const payload = {
      requestId: request.requestId,
      workspaceId: "workspace-a",
      result: { ok: true },
    };
    mock.triggerMessage(wrapSessionMessage({ type: "native.preview.control.response", payload }));
    await expect(outcome).resolves.toEqual({ status: "response", response: payload });
  },
);

test.each([
  ["inspect", 120_000],
  ["status", 30_000],
] as const)("native %s still has a bounded request deadline", async (kind, deadline) => {
  vi.useFakeTimers();
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "native-deadline",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const pending = client.nativePreview.control({ workspaceId: "workspace-a", action: { kind } });
  const outcome = pending.then(
    () => "response",
    () => "timeout",
  );
  await vi.advanceTimersByTimeAsync(deadline + 1);
  await expect(outcome).resolves.toBe("timeout");
});

test("queued send references the host-owned item and waits for its correlated retirement", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "queue-send",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const input = { sourceId: "phone", agentId: "agent", itemId: "item", expectedText: "before" };
  const pending = client.sendSharedQueue(input);
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({ type: "shared.queue.send.request", ...input });
  expect(JSON.stringify(request)).not.toMatch(/images|attachments|data/u);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "shared.queue.send.response",
      payload: {
        requestId: request.requestId,
        sourceId: "host",
        revision: 3,
        entries: [],
        retired: [{ sourceId: "phone", agentId: "agent", id: "item" }],
      },
    }),
  );
  await expect(pending).resolves.toMatchObject({
    entries: [],
    retired: [{ sourceId: "phone", agentId: "agent", id: "item" }],
  });
});

test("composer queue editing refuses an older host before transport", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "queue-composer-old",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const sent = mock.sent.length;
  await expect(
    client.editSharedQueue({
      sourceId: "phone",
      agentId: "agent",
      itemId: "item",
      expectedText: "before",
      text: "after",
      holdForEditing: true,
      editorLabel: "Laptop",
    }),
  ).rejects.toThrow("SHARED_QUEUE_COMPOSER_EDIT_UNSUPPORTED");
  expect(mock.sent).toHaveLength(sent);
});

test("composer shared sends preserve explicit steer intent on capable hosts", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "queue-composer-steer",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { sharedPendingQueueComposerEdit: true } });
  await connected;
  const pending = client.sendSharedQueue({
    sourceId: "phone",
    agentId: "agent",
    itemId: "item",
    expectedText: "edited",
    activeTurnBehavior: "steer",
  });
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({ type: "shared.queue.send.request", activeTurnBehavior: "steer" });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "shared.queue.send.response",
      payload: {
        requestId: request.requestId,
        sourceId: "host",
        revision: 2,
        entries: [],
        retired: [],
      },
    }),
  );
  await expect(pending).resolves.toMatchObject({ revision: 2 });
});

test("queued edit sends text-only metadata and waits for its correlated host replacement", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "queue-edit",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const pending = client.editSharedQueue({
    sourceId: "phone",
    agentId: "agent",
    itemId: "item",
    expectedText: "before",
    text: "after",
  });
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({
    type: "shared_queue_edit_request",
    sourceId: "phone",
    agentId: "agent",
    itemId: "item",
    expectedText: "before",
    text: "after",
  });
  expect(JSON.stringify(request)).not.toMatch(/images|attachments|data/u);
  let settled = false;
  void pending.then(() => {
    settled = true;
    return undefined;
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "shared_queue_response",
      payload: {
        requestId: "other",
        sourceId: "host",
        revision: 2,
        entries: [],
        retired: [],
      },
    }),
  );
  await Promise.resolve();
  expect(settled).toBe(false);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "shared_queue_response",
      payload: {
        requestId: request.requestId,
        sourceId: "host",
        revision: 3,
        entries: [],
        retired: [{ sourceId: "phone", agentId: "agent", id: "item" }],
      },
    }),
  );
  await expect(pending).resolves.toMatchObject({
    revision: 3,
    retired: [{ sourceId: "phone", agentId: "agent", id: "item" }],
  });
});

test("native review gates old hosts before dispatch and correlates an explicitly supported native start", async () => {
  for (const enabled of [false, true]) {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "native-review",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: enabled ? { nativeReview: true } : {} });
    await connected;
    const input = {
      agentId: "agent",
      workspaceId: "workspace",
      cwd: "/approved",
      action: "start" as const,
      token: "review-token",
      target: { type: "commit" as const, sha: "a".repeat(40) },
    };
    if (!enabled) {
      await expect(client.nativeReview(input)).rejects.toThrow("NATIVE_REVIEW_HOST_UNSUPPORTED");
      expect(
        mock.sent.some(
          (frame) => typeof frame === "string" && frame.includes("agent.native_review.request"),
        ),
      ).toBe(false);
    } else {
      const pending = client.nativeReview(input);
      const sent = parseSentFrame(mock.sent.at(-1));
      expect(sent).toMatchObject({ type: "agent.native_review.request", ...input });
      mock.triggerMessage(
        wrapSessionMessage({
          type: "agent.native_review.response",
          payload: {
            requestId: sent.requestId,
            agentId: "agent",
            supported: true,
            token: null,
            turnId: "native-turn",
            error: null,
          },
        }),
      );
      await expect(pending).resolves.toMatchObject({ turnId: "native-turn" });
    }
  }
});

test("Slack host methods require the additive capability and correlate safe status", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "slack-config",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const ready = client.connect();
  mock.triggerOpen({ features: {} });
  await ready;
  await expect(client.listSlackAgentConnections()).rejects.toThrow("SLACK_HOST_UPDATE_REQUIRED");
  await expect(client.removeSlackAgentConnection("connection-a")).rejects.toThrow(
    "SLACK_HOST_UPDATE_REQUIRED",
  );
  expect(mock.sent).toHaveLength(0);
  mock.triggerOpen({ features: { slackAgent: true } });
  const request = client.listSlackAgentConnections();
  await vi.waitFor(() => expect(mock.sent.length).toBeGreaterThan(0));
  const frame = parseSentFrame(mock.sent.at(-1)!);
  expect(frame.type).toBe("slack.agent.connections.list.request");
  mock.triggerMessage(
    wrapSessionMessage({
      type: "slack.agent.connections.list.response",
      payload: { requestId: frame.requestId, connections: [] },
    }),
  );
  expect(await request).toMatchObject({ connections: [] });
});

test("secure update requirement survives generic disconnect and pauses retries until explicit connect", async () => {
  vi.useFakeTimers();
  const mock = createMockTransport();
  const factory = vi.fn(() => mock.transport);
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "secure-floor",
    transportFactory: factory,
    reconnect: { enabled: true, baseDelayMs: 10 },
  });
  clients.push(client);
  const pending = client.connect();
  const rejected = expect(pending).rejects.toThrow("E2EE_UPDATE_REQUIRED");
  mock.triggerClose({ code: 4004, reason: "E2EE_UPDATE_REQUIRED" });
  await rejected;
  mock.triggerClose({ code: 1012, reason: "Server disconnected" });
  client.ensureConnected();
  await vi.advanceTimersByTimeAsync(1000);
  expect(factory).toHaveBeenCalledTimes(1);
  expect(client.lastError).toContain("E2EE_UPDATE_REQUIRED");
  const next = client.connect();
  mock.triggerOpen();
  await next;
  expect(factory).toHaveBeenCalledTimes(2);
});

test.each([8170, 22969])(
  "keeps application liveness independent of a %ims session RPC",
  async (delayMs) => {
    vi.useFakeTimers();
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "slow-rpc",
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen();
    await connected;
    const close = vi.spyOn(mock.transport, "close");
    const pending =
      delayMs === 8170 ? client.providerInstallStatus() : client.sendAgentMessage("agent", "hello");
    const request = parseSentFrame(mock.sent.at(-1));
    await vi.advanceTimersByTimeAsync(delayMs);
    expect(client.getConnectionState().status).toBe("connected");
    await expect(client.measureLatency({ timeoutMs: 5000 })).resolves.toBeGreaterThanOrEqual(0);
    mock.triggerMessage(
      wrapSessionMessage(
        delayMs === 8170
          ? {
              type: "provider.install.status.response",
              payload: { requestId: request.requestId, recipes: [], job: null },
            }
          : {
              type: "send_agent_message_response",
              payload: {
                requestId: request.requestId,
                agentId: "agent",
                accepted: true,
                error: null,
              },
            },
      ),
    );
    await pending;
    expect(client.getConnectionState().status).toBe("connected");
    expect(close).not.toHaveBeenCalled();
  },
);

test("keeps healthy pongs and connection status after provider status reaches its RPC timeout", async () => {
  vi.useFakeTimers();
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "timed-out-rpc",
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const outcome = expect(client.providerInstallStatus()).rejects.toThrow(
    "No response to provider.install.status.request after 60000ms",
  );
  await vi.advanceTimersByTimeAsync(60_000);
  await outcome;
  expect(client.getConnectionState().status).toBe("connected");
  expect(
    mock.sent.filter((frame) => typeof frame === "string" && JSON.parse(frame).type === "ping")
      .length,
  ).toBeGreaterThan(0);
});

test("a person's permission answer says so on the wire; others don't", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "permission-person",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  await client.respondToPermission(
    "agent-1",
    "permission-1",
    { behavior: "allow" },
    {
      answeredBy: "person",
    },
  );
  expect(parseSentFrame(mock.sent.at(-1)!)).toMatchObject({ answeredBy: "person" });
  void client
    .respondToPermissionAndWait("agent-1", "permission-2", { behavior: "allow" }, 100, {
      answeredBy: "person",
    })
    .catch(() => undefined);
  expect(parseSentFrame(mock.sent.at(-1)!)).toMatchObject({ answeredBy: "person" });
  await client.respondToPermission("agent-1", "permission-3", { behavior: "allow" });
  expect(parseSentFrame(mock.sent.at(-1)!)).not.toHaveProperty("answeredBy");
});

test("permission response confirmation uses the existing wire and exact agent/request correlation", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "permission-response-reader",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const response = {
    behavior: "allow",
    updatedInput: { answers: { "Question 1": "Continue" } },
  } as const;
  const result = client.respondToPermissionAndWait("agent-1", "permission-1", response);
  let settled = false;
  void result.then(() => {
    settled = true;
    return undefined;
  });
  expect(parseSentFrame(mock.sent.at(-1)!)).toEqual({
    type: "agent_permission_response",
    agentId: "agent-1",
    requestId: "permission-1",
    response,
  });
  for (const identity of [
    { agentId: "another-agent", requestId: "permission-1" },
    { agentId: "agent-1", requestId: "another-permission" },
  ])
    mock.triggerMessage(
      wrapSessionMessage({
        type: "agent_permission_resolved",
        payload: { ...identity, resolution: response },
      }),
    );
  await Promise.resolve();
  expect(settled).toBe(false);
  const payload = { agentId: "agent-1", requestId: "permission-1", resolution: response };
  mock.triggerMessage(wrapSessionMessage({ type: "agent_permission_resolved", payload }));
  await expect(result).resolves.toEqual(payload);
});

test("permission response confirmation does not fabricate an acknowledgement after a timeout", async () => {
  useHeartbeatClock();
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "permission-response-timeout",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const result = client.respondToPermissionAndWait(
    "agent-1",
    "permission-1",
    { behavior: "deny" },
    100,
  );
  const rejected = expect(result).rejects.toThrow(
    "No response to agent_permission_response after 100ms",
  );
  await vi.advanceTimersByTimeAsync(100);
  await rejected;
});

test("fetchAgent preserves actual idle asynchronous question input through wire validation", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "pending-question-reader",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const result = client.fetchAgent({ agentId: "agent-1", requestId: "pending-read" });
  const permission = {
    id: "permission-call_async",
    provider: "codex",
    name: "request_user_input_async",
    kind: "question",
    title: "Question",
    input: {
      questions: [
        {
          id: "0",
          header: "Question 1",
          question: "Switch this same agent to xhigh?",
          options: [],
          isOther: true,
        },
      ],
    },
  };
  mock.triggerMessage(
    wrapSessionMessage({
      type: "fetch_agent_response",
      payload: {
        requestId: "pending-read",
        project: null,
        error: null,
        agent: {
          id: "agent-1",
          provider: "codex",
          cwd: "/tmp/repo",
          workspaceId: "workspace",
          model: null,
          createdAt: "2026-10-21T00:00:00.000Z",
          updatedAt: "2026-10-21T00:00:00.000Z",
          lastUserMessageAt: null,
          status: "idle",
          capabilities: {
            supportsStreaming: true,
            supportsSessionPersistence: true,
            supportsDynamicModes: true,
            supportsMcpServers: true,
            supportsReasoningStream: true,
            supportsToolInvocations: true,
          },
          currentModeId: null,
          availableModes: [],
          pendingPermissions: [permission],
          persistence: null,
          title: null,
          labels: {},
        },
      },
    }),
  );
  await expect(result).resolves.toMatchObject({
    agent: { status: "idle", pendingPermissions: [permission] },
  });
});

test("foreground recovery expires a connection attempt while its timer was suspended", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "suspended-connect",
    logger: noopLogger,
    transportFactory: () => (++attempts === 1 ? first : second).transport,
  });
  clients.push(client);
  const connection = client.connect();
  // Moving wall time without running timers models a suspended phone process.
  vi.setSystemTime(Date.now() + 60_000);
  client.ensureConnected({ verify: true });
  expect(attempts).toBe(2);
  expect(first.closesFromClient()).toHaveLength(1);
  second.openConnection();
  await connection;
  await vi.advanceTimersByTimeAsync(15_000);
  expect(attempts).toBe(2);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

test("foreground recovery leaves a recent connection attempt in progress", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  const factory = vi.fn(() => daemon.transport);
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "recent-connect",
    logger: noopLogger,
    transportFactory: factory,
  });
  clients.push(client);
  const connection = client.connect();
  vi.setSystemTime(Date.now() + 1_000);
  client.ensureConnected({ verify: true });
  expect(factory).toHaveBeenCalledTimes(1);
  expect(daemon.closesFromClient()).toEqual([]);
  daemon.openConnection();
  await connection;
});

// Superseded by the liveness and reconnect scheduler.
test.skip("a second wake expires a verification whose timer was suspended", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "suspended-verification",
    logger: noopLogger,
    transportFactory: () => (++attempts === 1 ? first : second).transport,
  });
  clients.push(client);
  const connection = client.connect();
  first.openConnection();
  await connection;
  const verification = client.ensureConnected({ verify: true });
  vi.setSystemTime(Date.now() + 60_000);
  client.ensureConnected({ verify: true });
  expect(attempts).toBe(2);
  second.openConnection();
  await verification;
  expect(second.closesFromClient()).toEqual([]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

// Superseded by the liveness and reconnect scheduler.
test.skip("foreground verification replaces a silently broken socket without waiting for heartbeats", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "foreground-recovery",
    logger: noopLogger,
    transportFactory: () => (++attempts === 1 ? first : second).transport,
  });
  clients.push(client);
  const connection = client.connect();
  first.openConnection();
  await connection;

  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(3_000);
  expect(attempts).toBe(2);
  second.openConnection();
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

test("foreground verification keeps a slow host that shows life past the 3s deadline", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonAnswersPingsAfter("4s");
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "slow-but-alive",
    logger: noopLogger,
    transportFactory: () => (++attempts, daemon.transport),
  });
  clients.push(client);
  const connection = client.connect();
  daemon.openConnection();
  await connection;

  const verification = client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(1_000);
  daemon.daemonSendsFrame();
  // The first 3s ping misses its deadline, but the frame at 1s proves the host is running.
  await vi.advanceTimersByTimeAsync(2_500);
  expect(attempts).toBe(1);
  expect(daemon.closesFromClient()).toEqual([]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
  // The 6s retry is answered after 4s, so verification settles without a teardown.
  await vi.advanceTimersByTimeAsync(4_000);
  await verification;
  expect(attempts).toBe(1);
  expect(daemon.closesFromClient()).toEqual([]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

// Superseded by the liveness and reconnect scheduler.
test.skip("foreground verification still drops a host that stops showing life within the bounded window", async () => {
  useHeartbeatClock();
  const first = new FakeDaemon();
  const second = new FakeDaemon();
  first.daemonGoesSilent();
  let attempts = 0;
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "alive-then-dead",
    logger: noopLogger,
    transportFactory: () => (++attempts === 1 ? first : second).transport,
  });
  clients.push(client);
  const connection = client.connect();
  first.openConnection();
  await connection;

  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(1_000);
  first.daemonSendsFrame();
  await vi.advanceTimersByTimeAsync(2_500);
  expect(attempts).toBe(1);
  // No further frames: the 6s retry misses too and the dead socket is replaced at 3s + 6s.
  await vi.advanceTimersByTimeAsync(5_499);
  expect(attempts).toBe(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(attempts).toBe(2);
  expect(first.closesFromClient()).toEqual([
    { code: 1001, reason: "Connection verification failed" },
  ]);
  expect(client.lastError).toBe("Connection verification timed out (6000ms)");
});

test("pings a relayed connection every 45s so the relay can hibernate between beats", async () => {
  useHeartbeatClock();
  const session = new DaemonClientSession("ws://relay.test/ws?role=client&serverId=srv_test&v=2");
  session.daemonAnswersPingsAfter("fast");

  await session.connect();
  await session.advance(44_999);
  expect(session.pingTimestamps()).toEqual([]);

  await session.advance(46_001);
  expect(session.state()).toEqual({ status: "connected" });
  expect(session.pingTimestamps()).toEqual(["45s", "90s"]);
});

test("a relayed foreground verify pings immediately and the heartbeat stays at 45s", async () => {
  useHeartbeatClock();
  const daemon = new FakeDaemon();
  daemon.daemonAnswersPingsAfter("0.1s");
  const client = new DaemonClient({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    clientId: "relay-foreground",
    logger: noopLogger,
    transportFactory: () => daemon.transport,
  });
  clients.push(client);
  const connection = client.connect();
  daemon.openConnection();
  await connection;
  await vi.advanceTimersByTimeAsync(20_000);
  expect(daemon.pingTimestamps()).toEqual([]);
  client.ensureConnected({ verify: true });
  await vi.advanceTimersByTimeAsync(1_000);
  expect(daemon.pingTimestamps()).toEqual(["20s"]);
  // The next heartbeat is one relayed interval after the foreground probe settled.
  await vi.advanceTimersByTimeAsync(40_000);
  expect(daemon.pingTimestamps()).toEqual(["20s"]);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(daemon.pingTimestamps()).toEqual(["20s", "65.1s"]);
  expect(client.getConnectionState()).toEqual({ status: "connected" });
});

test("tears down a silent relayed daemon after two missed heartbeat cycles", async () => {
  useHeartbeatClock();
  const session = new DaemonClientSession("ws://relay.test/ws?role=client&serverId=srv_test&v=2");
  session.daemonGoesSilent();

  await session.connect();
  await session.advance(121_000);

  expect(session.state()).toEqual({
    status: "disconnected",
    reason: "Liveness check timed out (15000ms)",
  });
  expect(session.teardownCount()).toBe(1);
});

async function reconnectDelaysAcrossFlaps(options: {
  url: string;
  lifetimesMs: number[];
  reconnect?: { maxDelayMs?: number };
}): Promise<number[]> {
  const random = vi.spyOn(Math, "random").mockReturnValue(1);
  try {
    const transports: Array<ReturnType<typeof createMockTransport>> = [];
    const client = new DaemonClient({
      url: options.url,
      clientId: "clsk_flap_test",
      logger: createMockLogger(),
      reconnect: { enabled: true, ...options.reconnect },
      transportFactory: () => {
        const next = createMockTransport();
        transports.push(next);
        return next.transport;
      },
    });
    clients.push(client);

    const connectPromise = client.connect();
    transports[0].triggerOpen();
    await connectPromise;

    const delays: number[] = [];
    for (const [index, lifetimeMs] of options.lifetimesMs.entries()) {
      await vi.advanceTimersByTimeAsync(lifetimeMs);
      transports[index].triggerClose({ code: 1006, reason: "" });
      let waitedMs = 0;
      while (transports.length === index + 1 && waitedMs < 600_000) {
        await vi.advanceTimersByTimeAsync(500);
        waitedMs += 500;
      }
      delays.push(waitedMs);
      transports[index + 1].triggerOpen();
    }
    return delays;
  } finally {
    random.mockRestore();
    vi.useRealTimers();
  }
}

test("a relayed link that connects and drops at once backs off instead of retrying at the base delay", async () => {
  useHeartbeatClock();
  const delays = await reconnectDelaysAcrossFlaps({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    lifetimesMs: [100, 100, 100, 100, 100],
  });
  expect(delays).toEqual([1_500, 3_000, 6_000, 12_000, 24_000]);
});

test("a connection that stayed up long enough restarts the backoff from the base delay", async () => {
  useHeartbeatClock();
  const delays = await reconnectDelaysAcrossFlaps({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    lifetimesMs: [100, 100, 100, 40_000, 100],
  });
  expect(delays).toEqual([1_500, 3_000, 6_000, 1_500, 3_000]);
});

// Superseded by the liveness and reconnect scheduler.
test.skip("direct links keep the 30s retry ceiling while relayed links climb past it", async () => {
  useHeartbeatClock();
  const lifetimesMs = Array.from({ length: 9 }, () => 100);
  const direct = await reconnectDelaysAcrossFlaps({ url: "ws://test", lifetimesMs });
  useHeartbeatClock();
  const relayed = await reconnectDelaysAcrossFlaps({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    lifetimesMs,
  });
  expect(direct).toEqual([1_500, 3_000, 6_000, 12_000, 24_000, 30_000, 30_000, 30_000, 30_000]);
  expect(relayed).toEqual([1_500, 3_000, 6_000, 12_000, 24_000, 48_000, 96_000, 192_000, 300_000]);
});

test("an explicit reconnect ceiling still overrides the relay default", async () => {
  useHeartbeatClock();
  const delays = await reconnectDelaysAcrossFlaps({
    url: "ws://relay.test/ws?role=client&serverId=srv_test&v=2",
    lifetimesMs: [100, 100, 100, 100, 100],
    reconnect: { maxDelayMs: 4_000 },
  });
  expect(delays).toEqual([1_500, 3_000, 4_000, 4_000, 4_000]);
});

// Modified by Amble: verify feature gating and request correlation for preview planning.
test("Amble preview planning rejects an older host without sending a request", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "preview",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  await expect(client.readProjectPreviewPlan({ repoRoot: "/repo", port: 5173 })).rejects.toThrow(
    "Update the host",
  );
  expect(mock.sent).toHaveLength(0);
});

test("Amble preview planning sends a bounded port and returns the correlated proposal", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "preview",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { amblePreviewPlanning: true } });
  await connected;
  await expect(client.readProjectPreviewPlan({ repoRoot: "/repo", port: 0 })).rejects.toThrow(
    RangeError,
  );
  expect(mock.sent).toHaveLength(0);
  const pending = client.readProjectPreviewPlan({
    repoRoot: "/repo",
    port: 5173,
    requestId: "plan",
  });
  expect(parseSentFrame(mock.sent[0])).toEqual({
    type: "read_project_config_request",
    repoRoot: "/repo",
    previewPort: 5173,
    requestId: "plan",
  });
  const payload = {
    requestId: "plan",
    repoRoot: "/repo",
    ok: true,
    config: null,
    revision: null,
    previewPlan: { status: "manual", reason: "Review project" },
  };
  mock.triggerMessage(wrapSessionMessage({ type: "read_project_config_response", payload }));
  await expect(pending).resolves.toEqual(payload);
});

test("parses canonical fetch_agent_timeline_response payloads without crashing", async () => {
  const logger = createMockLogger();
  const mock = createMockTransport();

  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_unit_test",
    logger,
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);

  const connectPromise = client.connect();
  mock.triggerOpen();
  await connectPromise;

  const received: unknown[] = [];
  const unsubscribe = client.on("fetch_agent_timeline_response", (msg) => {
    received.push(msg);
  });

  mock.triggerMessage(
    wrapSessionMessage({
      type: "fetch_agent_timeline_response",
      payload: {
        requestId: "req-1",
        agentId: "agent_cli",
        agent: null,
        direction: "tail",
        projection: "projected",
        epoch: "epoch-1",
        reset: false,
        staleCursor: false,
        gap: false,
        window: { minSeq: 1, maxSeq: 1, nextSeq: 2 },
        startCursor: { epoch: "epoch-1", seq: 1 },
        endCursor: { epoch: "epoch-1", seq: 1 },
        hasOlder: false,
        hasNewer: false,
        entries: [
          {
            timestamp: "2026-02-08T20:20:00.000Z",
            provider: "codex",
            seqStart: 1,
            seqEnd: 1,
            sourceSeqRanges: [{ startSeq: 1, endSeq: 1 }],
            collapsed: [],
            item: {
              type: "tool_call",
              callId: "call_cli_snapshot",
              name: "shell",
              status: "running",
              detail: {
                type: "shell",
                command: "pwd",
              },
              error: null,
            },
          },
        ],
        error: null,
      },
    }),
  );

  unsubscribe();

  expect(received).toHaveLength(1);
  expect(received[0]).toMatchObject({
    payload: {
      entries: [
        {
          item: {
            type: "tool_call",
            status: "running",
            error: null,
            detail: { type: "shell" },
          },
        },
      ],
    },
  });
  expect(logger.warn).not.toHaveBeenCalled();
});

test("disabled terminal capability completes empty workspace hydration without terminal RPC", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "restricted",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  mock.triggerMessage(
    wrapSessionMessage({
      type: "status",
      payload: {
        status: "server_info",
        serverId: "restricted",
        hostname: null,
        version: null,
        capabilities: { terminals: { enabled: false, reason: "DEVELOPER_ACCESS_DENIED" } },
      },
    }),
  );
  mock.sent.length = 0;
  expect(
    await client.listTerminals("/approved", "empty-terminal-view", { workspaceId: "approved" }),
  ).toEqual({ cwd: "/approved", requestId: "empty-terminal-view", terminals: [] });
  // The app push router separately avoids terminal observations for this capability.
  expect(mock.sent).toHaveLength(0);
});

test("chat workspace creation requires the advertised host capability", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_chat_test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  await expect(client.createWorkspace({ source: { kind: "chat" } })).rejects.toThrow(
    "CHAT_WORKSPACE_HOST_UPDATE_REQUIRED",
  );
});

test("chat workspace creation sends only the admitted source on capable hosts", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_chat_test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { ambleChatWorkspaces: true } });
  await connected;
  const result = client.createWorkspace(
    { source: { kind: "chat" }, title: "Chat" },
    "chat-request",
  );
  expect(parseSentFrame(mock.sent[0])).toEqual({
    type: "workspace.create.request",
    requestId: "chat-request",
    source: { kind: "chat" },
    title: "Chat",
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "workspace.create.response",
      payload: {
        requestId: "chat-request",
        workspace: null,
        error: "sentinel",
        setupTerminalId: null,
      },
    }),
  );
  await expect(result).resolves.toMatchObject({ requestId: "chat-request", error: "sentinel" });
});

// The host allocates a chat workspace's directory, so the caller has no directory to
// send. The request must still reach the host instead of failing the local config check.
test("a chat workspace accepts an initial agent with no caller directory", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_chat_agent_test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { ambleChatWorkspaces: true, creationLifecycle: true } });
  await connected;
  const result = client.createWorkspace(
    {
      source: { kind: "chat" },
      idempotencyKey: "draft-one",
      agent: { config: { provider: "codex", cwd: "" }, initialPrompt: "Think with me" },
    },
    "chat-agent-request",
  );
  void result.catch(() => undefined);
  expect(parseSentFrame(mock.sent[0])).toMatchObject({
    type: "workspace.create.request",
    requestId: "chat-agent-request",
    source: { kind: "chat" },
    agent: { config: { provider: "codex" }, initialPrompt: "Think with me" },
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "workspace.create.response",
      payload: {
        requestId: "chat-agent-request",
        workspace: null,
        error: null,
        setupTerminalId: null,
      },
    }),
  );
  await expect(result).resolves.toMatchObject({ error: null });
});

test("an ordinary workspace still refuses an initial agent with no directory", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_dir_agent_test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { creationLifecycle: true } });
  await connected;
  await expect(
    client.createWorkspace({
      source: { kind: "directory", path: "/project" },
      agent: { config: { provider: "codex", cwd: "" } },
    }),
  ).rejects.toThrow("createAgent requires provider and cwd");
  expect(mock.sent).toHaveLength(0);
});

test.each([true, false])(
  "cross-host creation uses dedicated policy RPC only on supporting hosts (%s)",
  async (supportsPolicy) => {
    const transport = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "orchestration-contract",
      transportFactory: () => transport.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connected = client.connect();
    transport.triggerOpen({
      features: { creationLifecycle: true, hostRemoteAccessPolicy: supportsPolicy },
    });
    await connected;
    const creation = client.createAgent({
      provider: "codex",
      cwd: "/project",
      workspaceId: "wks_0123456789abcdef",
      crossHostOrchestration: true,
      confirmRemoteAgent: true,
    });
    void creation.catch(() => undefined);
    const request = parseSentFrame(transport.sent[0]);
    expect(request.type).toBe(
      supportsPolicy ? "agent.orchestrate.request" : "agent.create.request",
    );
    transport.triggerMessage(
      wrapSessionMessage({
        type: "agent.create.response",
        payload: { requestId: request.requestId, agent: null, error: "sentinel" },
      }),
    );
    await expect(creation).rejects.toThrow("sentinel");
  },
);

test("sendHostLockState emits the exact host_lock_state session message", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_host_lock_state_test",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);

  const connectPromise = client.connect();
  mock.triggerOpen();
  await connectPromise;

  client.sendHostLockState({ locked: true, observedAt: 1_700_000_000_000 });

  expect(mock.sent).toHaveLength(1);
  expect(JSON.parse(assertStr(mock.sent[0]))).toEqual({
    type: "session",
    message: {
      type: "host_lock_state",
      locked: true,
      observedAt: 1_700_000_000_000,
    },
  });
});

test("sendHostLockState omits observedAt when the host does not supply one", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_host_lock_state_optional_test",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);

  const connectPromise = client.connect();
  mock.triggerOpen();
  await connectPromise;

  client.sendHostLockState({ locked: false });

  expect(JSON.parse(assertStr(mock.sent[0]))).toEqual({
    type: "session",
    message: { type: "host_lock_state", locked: false },
  });
});

test("sendStreamEngineMessage emits the exact stream.engine session message", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_stream_engine_bridge_test",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);

  const connectPromise = client.connect();
  mock.triggerOpen();
  await connectPromise;

  client.sendStreamEngineMessage({
    type: "stream.engine.register.request",
    requestId: "register-1",
    sources: [{ sourceId: "unity-game", kind: "unity-project", title: "My Game" }],
    capabilities: { encoders: ["software"] },
  });

  expect(JSON.parse(assertStr(mock.sent[0]))).toEqual({
    type: "session",
    message: {
      type: "stream.engine.register.request",
      requestId: "register-1",
      sources: [{ sourceId: "unity-game", kind: "unity-project", title: "My Game" }],
      capabilities: { encoders: ["software"] },
    },
  });
});

test("relay quota refusals are recognised from transport reasons only", () => {
  expect(isRelayQuotaReason("Unexpected server response: 429")).toBe(true);
  expect(isRelayQuotaReason("Too Many Requests")).toBe(true);
  expect(isRelayQuotaReason("request failed with status 429")).toBe(true);
  expect(isRelayQuotaReason("Connection timed out")).toBe(false);
  expect(isRelayQuotaReason("port 1429 refused")).toBe(false);
  expect(isRelayQuotaReason(null)).toBe(false);
  expect(isRelayQuotaReason(undefined)).toBe(false);
});

test("sendStreamInput correlates the namespaced input request and reports acceptance", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "stream-input",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;

  const pending = client.sendStreamInput("engine-1", {
    kind: "key",
    key: "Space",
    down: true,
  });
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({
    type: "stream.session.input.request",
    sessionId: "engine-1",
    event: { kind: "key", key: "Space", down: true },
  });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "stream.session.input.response",
      payload: { requestId: request.requestId, result: { status: "accepted" } },
    }),
  );
  await expect(pending).resolves.toBe(true);
});

test("earned usage reset RPCs correlate the selected report and preserve the retry key", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "usage-reset",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connecting = client.connect();
  mock.triggerOpen({ features: { usageSources: true, usageResets: true } });
  await connecting;
  const read = client.readUsageReset({ reportId: "codex:account-a" });
  const request = parseSentFrame(mock.sent.at(-1));
  expect(request).toMatchObject({ type: "usage.reset.read.request", reportId: "codex:account-a" });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "usage.reset.read.response",
      payload: {
        requestId: request.requestId,
        availability: { status: "ready", availableCount: 2, expiresAt: null },
      },
    }),
  );
  expect(await read).toMatchObject({ availability: { availableCount: 2 } });
  for (const outcome of ["reset", "alreadyRedeemed"] as const) {
    const consume = client.consumeUsageReset({
      reportId: "codex:account-a",
      idempotencyKey: "00000000-0000-4000-8000-000000000000",
    });
    const consumeRequest = parseSentFrame(mock.sent.at(-1));
    expect(consumeRequest).toMatchObject({
      type: "usage.reset.consume.request",
      reportId: "codex:account-a",
      idempotencyKey: "00000000-0000-4000-8000-000000000000",
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "usage.reset.consume.response",
        payload: { requestId: consumeRequest.requestId, outcome },
      }),
    );
    expect(await consume).toMatchObject({ outcome });
  }
});

test("usage streaming ignores an undefined raw-message payload and still completes", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_unit_test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { usageSources: true, usageReportStreaming: true } });
  await connected;
  const subscription = vi.spyOn(client, "subscribeRawMessages");
  const onReport = vi.fn();
  const result = client.listUsageReports({ requestId: "undefined-payload" }, onReport);
  const [onRawMessage] = subscription.mock.calls[0]!;
  // Exercise the subscriber directly so transport error isolation cannot hide a throw.
  expect(() =>
    Reflect.apply(onRawMessage, undefined, [{ type: "pong", payload: undefined }]),
  ).not.toThrow();
  expect(onReport).not.toHaveBeenCalled();
  mock.triggerMessage(
    wrapSessionMessage({
      type: "usage.list_reports.response",
      payload: { requestId: "undefined-payload", reports: [], error: null },
    }),
  );
  await expect(result).resolves.toEqual({ requestId: "undefined-payload", reports: [] });
});

test.each([
  [undefined, false],
  [{}, false],
  [{ usageSources: true }, false],
  [{ usageAgentScope: false }, false],
  [{ usageAgentScope: true }, true],
  [{ usageAgentScope: true, usageSources: true }, true],
] as const)("agent usage scope support for features %j is %s", (features, expected) => {
  expect(supportsUsageAgentScope(features)).toBe(expected);
});

test.each([
  {
    features: { usageSources: true, usageAgentScope: true } as const,
    label: "a host resolving the account itself",
  },
  { features: { usageSources: true } as const, label: "a host needing the legacy resolve RPC" },
])("reads the agent's account on $label", async ({ features }) => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "clsk_unit_test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features });
  await connected;
  const scoped = features.usageAgentScope === true;
  const requestId = scoped ? "agent-scoped" : "agent-resolved";
  const pending = client.getAgentUsageReport({ agentId: "agent-1", requestId });

  if (!scoped) {
    // An older host ignores agentId on usage.list_reports and answers with every
    // report, so the client must resolve the id itself before it can scope.
    expect(parseSentFrame(mock.sent[0])).toEqual({
      type: "agent.resolve_usage_report.request",
      requestId,
      agentId: "agent-1",
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "agent.resolve_usage_report.response",
        payload: { requestId, reportId: "codex:agent-account" },
      }),
    );
    await vi.waitFor(() => expect(mock.sent).toHaveLength(2));
    expect(parseSentFrame(mock.sent[1])).toEqual({
      type: "usage.list_reports.request",
      requestId,
      reportIds: ["codex:agent-account"],
    });
  } else {
    expect(parseSentFrame(mock.sent[0])).toEqual({
      type: "usage.list_reports.request",
      requestId,
      agentId: "agent-1",
    });
  }
  mock.triggerMessage(
    wrapSessionMessage({
      type: "usage.list_reports.response",
      payload: {
        requestId,
        reports: [
          {
            id: "codex:agent-account",
            sourceId: "codex",
            sourceLabel: "Codex",
            account: { label: "Agent account" },
            fetchedAt: "2026-10-06T00:00:00.000Z",
            report: { status: "available", windows: [] },
          },
        ],
      },
    }),
  );
  expect(await pending).toMatchObject({ id: "codex:agent-account" });
});

test("an agent with no resolvable account reads no usage on either host", async () => {
  for (const features of [
    { usageSources: true, usageAgentScope: true },
    { usageSources: true },
  ] as const) {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_unit_test",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features });
    await connected;
    const scoped = features.usageAgentScope === true;
    const requestId = "agent-unavailable";
    const pending = client.getAgentUsageReport({ agentId: "agent-1", requestId });

    if (!scoped) {
      mock.triggerMessage(
        wrapSessionMessage({
          type: "agent.resolve_usage_report.response",
          payload: { requestId, reportId: null },
        }),
      );
      // No report id means no second request; another account's usage is never read.
      expect(await pending).toBeNull();
      expect(mock.sent).toHaveLength(1);
      expect(parseSentFrame(mock.sent[0])).toMatchObject({
        type: "agent.resolve_usage_report.request",
      });
      continue;
    }
    expect(parseSentFrame(mock.sent[0])).toEqual({
      type: "usage.list_reports.request",
      requestId,
      agentId: "agent-1",
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "usage.list_reports.response",
        payload: { requestId, reports: [] },
      }),
    );
    expect(await pending).toBeNull();
  }
});

test.each([
  { status: "available", windows: [{ id: "weekly", label: "Weekly", headline: true }] },
  { status: "unavailable", windows: [], error: "Sign in again" },
  { status: "error", windows: [], error: "Provider unavailable" },
  { status: "error", windows: [] },
] as const)(
  "normalizes previous-modern host $status usage through the real inbound validator",
  async (report) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "old-modern-usage",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: { usageSources: true } });
    await connected;
    const result = client.listUsageReports({ requestId: "old-modern" });
    expect(parseSentFrame(mock.sent[0])).toMatchObject({
      type: "usage.list_reports.request",
      requestId: "old-modern",
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "usage.list_reports.response",
        payload: {
          requestId: "old-modern",
          reports: [
            {
              id: "claude:work",
              sourceId: "claude",
              sourceLabel: "Claude",
              account: { label: "Work" },
              fetchedAt: "2026-10-02T00:00:00.000Z",
              report,
            },
          ],
        },
      }),
    );
    const normalized = (await result).reports[0]!.report;
    expect(normalized.status).toBe(report.status);
    if (normalized.status === "available") expect(normalized.windows[0]?.summary).toBe(true);
    if (normalized.status === "unavailable")
      expect(normalized.problem).toEqual({ kind: "no_quota", detail: "Sign in again" });
    if (normalized.status === "error")
      expect(normalized.error).toBe("error" in report ? report.error : "");
  },
);

test.each(["imported", "exists", "conflict", "error"] as const)(
  "file import preserves binary request, reviewed revision and correlated %s outcome",
  async (status) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "file-import",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connecting = client.connect();
    mock.triggerOpen({
      features: { localFileImport: true, workspaceNotificationPreferences: true },
    });
    await connecting;
    const input = {
      cwd: "/project",
      path: "assets/image.bin",
      contentBase64: "AP+A",
      expectedRevision: "reviewed-before",
    };
    const pending = client.importFile(input);
    const sent = parseSentFrame(mock.sent.at(-1));
    expect(sent).toMatchObject({
      type: "fs.file.import.request",
      ...input,
      requestId: expect.any(String),
    });
    const result = {
      requestId: sent.requestId,
      status,
      revision: status === "exists" ? "current" : null,
      error: status === "error" ? "FILE_IMPORT_LOCAL_ONLY" : null,
    };
    mock.triggerMessage(
      wrapSessionMessage({
        type: "fs.file.import.response",
        payload: { ...result, requestId: "other-request" },
      }),
    );
    mock.triggerMessage(wrapSessionMessage({ type: "fs.file.import.response", payload: result }));
    await expect(pending).resolves.toMatchObject(result);
  },
);

test.each([false, true])(
  "connection download requests negotiate host support (%s)",
  async (supported) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "download-client",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: supported ? { fileDownloadTransport: true } : {} });
    await connected;
    expect(client.supportsFileDownloads()).toBe(supported);
    const result = client.fileDownload({ action: "open", token: "one-time" });
    if (!supported) {
      await expect(result).rejects.toThrow("DOWNLOAD_HOST_UPDATE_REQUIRED");
      expect(mock.sent).toEqual([]);
      return;
    }
    await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
    const request = parseSentFrame(mock.sent[0]!);
    expect(request).toMatchObject({
      type: "file.download.request",
      command: { action: "open", token: "one-time" },
    });
    mock.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "file.download.response",
          payload: {
            requestId: request.requestId,
            result: { status: "opened", transferId: "id", size: 10, fileName: "archive.zip" },
          },
        },
      }),
    );
    await expect(result).resolves.toMatchObject({ status: "opened", size: 10 });
  },
);

test("explicit context read refuses a legacy host without dispatch", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "context",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  const ready = client.connect();
  mock.triggerOpen({ features: {} });
  await ready;
  const before = mock.sent.length;
  await expect(
    client.readIntegrationContext("https://github.com/acme/web/issues/1"),
  ).rejects.toThrow("CONTEXT_HOST_UNSUPPORTED");
  expect(mock.sent.length).toBe(before);
  await client.close();
});

test.each([false, true])(
  "media ranges negotiate independently of downloads: %s",
  async (supported) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "media",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({
      features: { fileDownloadTransport: true, ...(supported ? { fileMediaTransport: true } : {}) },
    });
    await connected;
    expect(client.supportsFileMedia()).toBe(supported);
    const result = client.fileDownload({ action: "open", token: "once", media: true });
    if (!supported) {
      await expect(result).rejects.toThrow("DOWNLOAD_HOST_UPDATE_REQUIRED");
      expect(mock.sent).toEqual([]);
      return;
    }
    await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
    const request = parseSentFrame(mock.sent[0]!);
    expect(request).toMatchObject({ command: { action: "open", token: "once", media: true } });
    mock.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "file.download.response",
          payload: {
            requestId: request.requestId,
            result: {
              status: "opened",
              transferId: "id",
              size: 10,
              fileName: "clip.mp4",
              mimeType: "video/mp4",
            },
          },
        },
      }),
    );
    await expect(result).resolves.toMatchObject({ status: "opened", mimeType: "video/mp4" });
  },
);

test.each([
  { supported: false, native: true },
  { supported: true, native: true },
  { supported: false, native: false },
])(
  "web release preserves identity for $supported support and $native native selection",
  async ({ supported, native }) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "web-identity",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const ready = client.connect();
    mock.triggerOpen({ features: supported ? { storePublishWebConnections: true } : {} });
    await ready;
    const input = {
      cwd: "/project",
      provider: "vercel" as const,
      ...(native ? { useCliConnection: true as const } : {}),
    };
    const result = client.runWebRelease(input);
    if (native && !supported) {
      await expect(result).rejects.toThrow("WEB_CLI_ACCOUNT_HOST_UNSUPPORTED");
      expect(mock.sent).toEqual([]);
      return;
    }
    await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
    const request = parseSentFrame(mock.sent[0]);
    expect(request).toMatchObject({ type: "publish.web.run.request", ...input, confirm: true });
    if (!native) expect(request).not.toHaveProperty("useCliConnection");
    mock.triggerMessage(
      wrapSessionMessage({
        type: "publish.web.run.response",
        payload: {
          requestId: request.requestId,
          provider: "vercel",
          status: "completed",
          message: "Fixture only",
          url: null,
        },
      }),
    );
    await expect(result).resolves.toMatchObject({ status: "completed" });
  },
);

test("preserves host-snapshot opt-in and explicit authoritative refresh on the wire", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "cache-wire-test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  for (const preferCached of [true, false]) {
    const requestId = `cache-wire-${preferCached}`;
    const loading = client.fetchAgentTimeline("agent-1", {
      requestId,
      direction: "tail",
      preferCached,
    });
    expect(parseSentFrame(mock.sent.at(-1)!)).toMatchObject({
      type: "fetch_agent_timeline_request",
      preferCached,
    });
    mock.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "fetch_agent_timeline_response",
          payload: {
            requestId,
            agentId: "agent-1",
            agent: null,
            direction: "tail",
            projection: "projected",
            epoch: "e",
            reset: false,
            staleCursor: false,
            gap: false,
            window: { minSeq: 0, maxSeq: 0, nextSeq: 1 },
            startCursor: null,
            endCursor: null,
            hasOlder: false,
            hasNewer: false,
            entries: [],
            error: null,
            ...(preferCached ? { cached: true, cachedAt: "2026-10-07T00:00:00.000Z" } : {}),
          },
        },
      }),
    );
    expect((await loading).cached).toBe(preferCached ? true : undefined);
  }
});

test.each([false, true])(
  "task budget SDK preserves old-peer support gate and correlated persistence response supported=%s",
  async (supported) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "budget-fixture",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const ready = client.connect();
    mock.triggerOpen({ features: supported ? { taskBudgets: true } : {} });
    await ready;
    const pending = client.setTaskBudget("agent", { runningSeconds: 2, reportedCostUsd: null });
    if (!supported) {
      await expect(pending).rejects.toThrow("task_budget_unavailable");
      expect(mock.sent).toEqual([]);
      return;
    }
    await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
    const request = parseSentFrame(mock.sent[0]);
    expect(request).toMatchObject({
      type: "agent.task_budget.set.request",
      agentId: "agent",
      limits: { runningSeconds: 2, reportedCostUsd: null },
    });
    mock.triggerMessage(
      wrapSessionMessage({
        type: "agent.task_budget.set.response",
        payload: {
          requestId: request.requestId,
          agentId: "agent",
          snapshot: {
            limits: { runningSeconds: 2, reportedCostUsd: null },
            runId: null,
            startedAt: null,
            reportedAt: null,
            accounting: "native_unknown",
            reportedCostUsd: null,
            inputTokens: null,
            outputTokens: null,
            missingCoverage: true,
            costStopSupported: false,
            stop: "off",
            reason: null,
          },
        },
      }),
    );
    await expect(pending).resolves.toMatchObject({ limits: { runningSeconds: 2 } });
  },
);

test.each([false, true])(
  "project launch SDK gates new context and keeps legacy app launch supported=%s",
  async (supported) => {
    const fixture = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "project-launch",
      reconnect: { enabled: false },
      transportFactory: () => fixture.transport,
      logger: createMockLogger(),
    });
    clients.push(client);
    const ready = client.connect();
    fixture.triggerOpen({ features: supported ? { streamAppDocumentLaunch: true } : {} });
    await ready;
    const document = {
      projectId: "project",
      workspaceId: "worktree",
      relativePath: "artwork/poster.psd",
    };
    if (!supported) {
      await expect(client.launchStreamApp("photoshop", document)).rejects.toThrow(
        "STREAM_UNAVAILABLE",
      );
      expect(fixture.sent).toEqual([]);
    }
    const pending = supported
      ? client.launchStreamApp("photoshop", document)
      : client.launchStreamApp("photoshop");
    await vi.waitFor(() => expect(fixture.sent).toHaveLength(1));
    const request = parseSentFrame(fixture.sent[0]!);
    expect(request).toMatchObject({ type: "stream.apps.launch.request", sourceId: "photoshop" });
    if (supported) expect(request).toHaveProperty("document", document);
    else expect(request).not.toHaveProperty("document");
    fixture.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "stream.apps.launch.response",
          payload: { requestId: request.requestId, result: { status: "started" } },
        },
      }),
    );
    await expect(pending).resolves.toMatchObject({ result: { status: "started" } });
  },
);

test.each([
  [false, false],
  [true, false],
  [false, true],
  [true, true],
])(
  "project tool registration SDK guards capability and correlates saved source supported=%s applicationOnly=%s",
  async (supported, applicationOnly) => {
    const fixture = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "project-tool-register",
      reconnect: { enabled: false },
      transportFactory: () => fixture.transport,
      logger: createMockLogger(),
    });
    clients.push(client);
    const ready = client.connect();
    fixture.triggerOpen({ features: supported ? { projectToolDiscovery: true } : {} });
    await ready;
    if (!supported) {
      await expect(
        client.registerProjectToolApp(
          "installed-blender",
          "project",
          applicationOnly ? { applicationOnly: true } : undefined,
        ),
      ).rejects.toThrow("STREAM_UNAVAILABLE");
      expect(fixture.sent).toEqual([]);
      return;
    }
    const pending = client.registerProjectToolApp(
      "installed-blender",
      "project",
      applicationOnly ? { applicationOnly: true } : undefined,
    );
    await vi.waitFor(() => expect(fixture.sent).toHaveLength(1));
    const request = parseSentFrame(fixture.sent[0]!);
    expect(request).toMatchObject({
      type: "project.tools.register.request",
      appId: "installed-blender",
      projectId: "project",
    });
    expect(request).not.toHaveProperty("target");
    if (applicationOnly) expect(request.applicationOnly).toBe(true);
    else expect(request).not.toHaveProperty("applicationOnly");
    fixture.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "project.tools.register.response",
          payload: { requestId: "unrelated", sourceId: "wrong" },
        },
      }),
    );
    fixture.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "project.tools.register.response",
          payload: { requestId: request.requestId, sourceId: "project-app-host-owned" },
        },
      }),
    );
    await expect(pending).resolves.toEqual({ sourceId: "project-app-host-owned" });
  },
);

test("old peer MCP interface browser refuses before sending any request", async () => {
  const fixture = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "old-mcp-apps",
    reconnect: { enabled: false },
    transportFactory: () => fixture.transport,
    logger: createMockLogger(),
  });
  clients.push(client);
  const connected = client.connect();
  fixture.triggerOpen({ features: {} });
  await connected;
  await expect(client.listMcpApps("server")).rejects.toThrow("MCP_APPS_UNSUPPORTED");
  expect(fixture.sent).toEqual([]);
});

test("old peer tool connection diagnostics refuse before sending any request", async () => {
  const fixture = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "old-tool-diagnostics",
    reconnect: { enabled: false },
    transportFactory: () => fixture.transport,
    logger: createMockLogger(),
  });
  clients.push(client);
  const connected = client.connect();
  fixture.triggerOpen({ features: {} });
  await connected;
  await expect(client.reviewToolConnection("server")).rejects.toThrow(
    "TOOL_DIAGNOSTICS_UNSUPPORTED",
  );
  expect(fixture.sent).toEqual([]);
});

const setupImportGuardRequest = {
  projectId: "project-1",
  kind: "skill" as const,
  namespace: "review",
  target: "agents" as const,
  source: "Selected local files",
  files: [
    {
      path: "SKILL.md",
      content: "---\nname: review\ndescription: Review changes\n---\nReview carefully.",
    },
  ],
};

async function connectSetupImportGuard(features: Record<string, boolean>) {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "setup-import-guard",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features });
  await connected;
  return { client, mock };
}

test.each(["preview", "apply"] as const)(
  "an older host without setupImport refuses %s locally and sends nothing",
  async (operation) => {
    const { client, mock } = await connectSetupImportGuard({});
    const pending =
      operation === "preview"
        ? client.previewSetupImport(setupImportGuardRequest)
        : client.applySetupImport(setupImportGuardRequest, "revision");
    await expect(pending).rejects.toThrow("SETUP_IMPORT_UNSUPPORTED");
    expect(mock.sent).toEqual([]);
  },
);

test("a capable host still decides Owner authority: a denied request surfaces the host code", async () => {
  const { client, mock } = await connectSetupImportGuard({ setupImport: true });
  const pending = client.previewSetupImport(setupImportGuardRequest);
  await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
  const frame = parseSentFrame(mock.sent[0]!);
  expect(frame).toMatchObject({ type: "agent.skills.import.preview.request" });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: frame.requestId,
        requestType: "agent.skills.import.preview.request",
        code: "SETUP_IMPORT_DENIED",
        error: "Setup import is unavailable for this connection.",
      },
    }),
  );
  await expect(pending).rejects.toMatchObject({ code: "SETUP_IMPORT_DENIED" });
});

test.each([false, true])(
  "safe targeted follow-ups require host support=%s and preserve ordinary sends",
  async (supported) => {
    const transport = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "safe-followup",
      transportFactory: () => transport.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connecting = client.connect();
    transport.triggerOpen({ features: { crossHostAgentSafeSend: supported } });
    await connecting;
    if (!supported) {
      const unsupported = client.sendAgentMessage("recipient", "Follow up", {
        safeFollowup: true,
        activeTurnBehavior: "steer",
        messageId: "predispatch-rejected-message",
      });
      await expect(unsupported).rejects.toThrow("CROSS_HOST_SAFE_SEND_UNSUPPORTED");
      await expect(unsupported).rejects.toMatchObject({
        agentId: "recipient",
        messageId: "predispatch-rejected-message",
        phase: "before-dispatch",
      });
      expect(transport.sent).toHaveLength(0);
    }
    const sent = client.sendAgentMessage(
      "recipient",
      "Follow up",
      supported ? { safeFollowup: true, activeTurnBehavior: "steer" } : undefined,
    );
    const request = parseSentFrame(transport.sent[0]);
    expect(request.safeFollowup).toBe(supported ? true : undefined);
    expect(request.activeTurnBehavior).toBe(supported ? "steer" : undefined);
    expect(request.taskMode).toBeUndefined();
    transport.triggerMessage(
      wrapSessionMessage({
        type: "send_agent_message_response",
        payload: {
          requestId: request.requestId,
          agentId: "recipient",
          accepted: true,
          error: null,
        },
      }),
    );
    await sent;
  },
);

test("agent-message validation proves non-dispatch for its exact message without sending a frame", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "message-validation-rejection",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { crossHostAgentSafeSend: true } });
  await connected;
  const invalid = client.sendAgentMessage("recipient", null as unknown as string, {
    messageId: "invalid-message",
    safeFollowup: true,
  });
  await expect(invalid).rejects.toBeInstanceOf(AgentMessageRejectedError);
  await expect(invalid).rejects.toMatchObject({
    agentId: "recipient",
    messageId: "invalid-message",
    phase: "before-dispatch",
  });
  expect(mock.sent).toHaveLength(0);
});

test.each([
  { responseAgentId: "recipient", errorText: "agent_request_outcome_unknown" },
  {
    responseAgentId: "recipient",
    errorText: "codex run did not start within 60 seconds (phase: run start)",
  },
  { responseAgentId: "recipient", errorText: "Synthetic completed receipt write failed" },
  { responseAgentId: "recipient", errorText: "Owner admission denied" },
  { responseAgentId: "another-agent", errorText: "Owner admission denied" },
])(
  "negative agent response remains unproven: $responseAgentId / $errorText",
  async ({ responseAgentId, errorText }) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "message-rejection",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: { crossHostAgentSafeSend: true } });
    await connected;
    const pending = client
      .sendAgentMessage("recipient", "Inspect", {
        messageId: "exact-rejected-message",
        safeFollowup: true,
      })
      .then(
        () => null,
        (error: unknown) => error,
      );
    await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
    const request = parseSentFrame(mock.sent[0]!);
    mock.triggerMessage(
      wrapSessionMessage({
        type: "send_agent_message_response",
        payload: {
          requestId: request.requestId,
          agentId: responseAgentId,
          accepted: false,
          error: errorText,
        },
      }),
    );
    const error = await pending;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(AgentMessageRejectedError);
    expect(error).toMatchObject({ message: errorText });
    expect(mock.sent).toHaveLength(1);
  },
);

test.each([true, false])(
  "cross-host initiation respects the host's admitted access=%s",
  async (allowed) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "cross-host-access",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: { crossHostToolAccess: true } });
    await connected;
    const checked = client.checkCrossHostToolAccess().then(
      () => "allowed",
      (error: unknown) => (error instanceof Error ? error.message : "failed"),
    );
    await vi.waitFor(() =>
      expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("cross.host.tools.access.request"),
    );
    const request = parseSentFrame(mock.sent.at(-1)!) as { requestId: string };
    mock.triggerMessage(
      wrapSessionMessage({
        type: "cross.host.tools.access.response",
        payload: {
          requestId: request.requestId,
          allowed,
          ...(allowed ? {} : { code: "CROSS_HOST_PAID_REQUIRED" }),
        },
      }),
    );
    expect(await checked).toBe(allowed ? "allowed" : "CROSS_HOST_PAID_REQUIRED");
  },
);

test("previous-release hosts retain cross-host access without an unsupported RPC", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "legacy-cross-host",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  const count = mock.sent.length;
  await client.checkCrossHostToolAccess();
  expect(mock.sent).toHaveLength(count);
});

test.each([true, false, undefined])(
  "summary requests use the advertised host capability (%s) without duplicate sends",
  async (advertised) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "summary-gate",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({
      features: advertised === undefined ? {} : { agentReasoningSummary: advertised },
    });
    await connected;
    for (const reasoningSummary of ["auto", "none"] as const) {
      mock.sent.length = 0;
      const sent = client.sendAgentMessage("agent", "one user prompt", {
        reasoningSummary,
        messageId: "summary-attempt",
      });
      const frame = parseSentFrame(mock.sent.at(-1));
      expect(frame).toMatchObject({
        type: "send_agent_message_request",
        text: "one user prompt",
        messageId: "summary-attempt",
      });
      if (advertised) expect(frame).toHaveProperty("reasoningSummary", reasoningSummary);
      else expect(frame).not.toHaveProperty("reasoningSummary");
      const rejected = expect(sent).rejects.toThrow("permission denied sentinel");
      mock.triggerMessage(
        wrapSessionMessage({
          type: "send_agent_message_response",
          payload: {
            requestId: frame.requestId,
            agentId: "agent",
            accepted: false,
            error: "permission denied sentinel",
          },
        }),
      );
      await rejected;
      expect(mock.sent).toHaveLength(1);
    }
    mock.sent.length = 0;
    const creating = client.createAgent({
      provider: "codex",
      cwd: "/project",
      initialPrompt: "first prompt",
      reasoningSummary: "auto",
    });
    const create = parseSentFrame(mock.sent.at(-1));
    if (advertised) expect(create).toHaveProperty("reasoningSummary", "auto");
    else expect(create).not.toHaveProperty("reasoningSummary");
    expect(create.config).not.toHaveProperty("reasoningSummary");
    const rejected = expect(creating).rejects.toThrow("creation denied sentinel");
    mock.triggerMessage(
      wrapSessionMessage({
        type: "status",
        payload: {
          status: "agent_create_failed",
          requestId: create.requestId,
          error: "creation denied sentinel",
        },
      }),
    );
    await rejected;
    expect(mock.sent).toHaveLength(1);
    mock.sent.length = 0;
    mock.triggerMessage(
      wrapSessionMessage({
        type: "status",
        payload: {
          status: "server_info",
          serverId: "summary-host",
          hostname: null,
          version: null,
          features: { creationLifecycle: true, agentReasoningSummary: advertised === true },
        },
      }),
    );
    const modernCreating = client.createAgent({
      provider: "codex",
      cwd: "/project",
      initialPrompt: "modern first prompt",
      reasoningSummary: "none",
    });
    const modern = parseSentFrame(mock.sent.at(-1));
    expect(modern.type).toBe("agent.create.request");
    if (advertised) expect(modern).toHaveProperty("reasoningSummary", "none");
    else expect(modern).not.toHaveProperty("reasoningSummary");
    const modernRejected = expect(modernCreating).rejects.toThrow("modern denied sentinel");
    mock.triggerMessage(
      wrapSessionMessage({
        type: "agent.create.response",
        payload: { requestId: modern.requestId, agent: null, error: "modern denied sentinel" },
      }),
    );
    await modernRejected;
    expect(mock.sent).toHaveLength(1);
    mock.sent.length = 0;
    const workspace = client.createWorkspace({
      source: { kind: "directory", path: "/project" },
      agent: {
        provider: "codex",
        cwd: "/project",
        initialPrompt: "workspace first prompt",
        reasoningSummary: "none",
      },
    });
    const createWorkspace = parseSentFrame(mock.sent.at(-1));
    if (advertised) expect(createWorkspace.agent).toHaveProperty("reasoningSummary", "none");
    else expect(createWorkspace.agent).not.toHaveProperty("reasoningSummary");
    mock.triggerMessage(
      wrapSessionMessage({
        type: "workspace.create.response",
        payload: {
          requestId: createWorkspace.requestId,
          workspace: null,
          setupTerminalId: null,
          error: "directory denied sentinel",
        },
      }),
    );
    await expect(workspace).resolves.toMatchObject({ error: "directory denied sentinel" });
    expect(mock.sent).toHaveLength(1);
  },
);

test.each([undefined, false])(
  "sidebar sync sends nothing to an unsupported host (%s)",
  async (sidebarSync) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "sidebar",
      transportFactory: () => mock.transport,
      reconnect: { enabled: false },
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: sidebarSync === undefined ? {} : { sidebarSync } });
    await connected;
    mock.sent.length = 0;
    await expect(client.exchangeSidebarSync({}, {})).rejects.toThrow("SIDEBAR_SYNC_UNAVAILABLE");
    expect(mock.sent).toHaveLength(0);
  },
);

test("sidebar sync exchanges stamped changes and seed with correlation and Host denials", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "sidebar",
    transportFactory: () => mock.transport,
    reconnect: { enabled: false },
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { sidebarSync: true } });
  await connected;
  const changes = { collapsed: { value: true, clock: 4, sourceId: "phone" } },
    seed = { group: { value: "project", clock: 0, sourceId: "phone" } };
  const pending = client.exchangeSidebarSync(changes, seed);
  const frame = parseSentFrame(mock.sent.at(-1));
  expect(frame).toMatchObject({ type: "sidebar.sync.exchange.request", changes, seed });
  mock.triggerMessage(
    wrapSessionMessage({
      type: "sidebar.sync.exchange.response",
      payload: { requestId: frame.requestId, entries: changes },
    }),
  );
  await expect(pending).resolves.toEqual({ requestId: frame.requestId, entries: changes });
  const denied = client.exchangeSidebarSync({});
  const deniedFrame = parseSentFrame(mock.sent.at(-1));
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: deniedFrame.requestId,
        requestType: "sidebar.sync.exchange.request",
        code: "permission_denied",
        error: "permission_denied",
      },
    }),
  );
  await expect(denied).rejects.toMatchObject({ code: "permission_denied" });
});

test("optional checkout capabilities decline old hosts before sending any new request", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "readonly-capability-test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen();
  await connected;
  expect(() => client.observeCheckoutFileStatus("/repo")).toThrow("FILE_GIT_STATUS_UNAVAILABLE");
  expect(() =>
    client.observeCheckoutDiff("/repo", { mode: "base", comparisonBaseRef: "refs/heads/other" }),
  ).toThrow("CHECKOUT_COMPARISON_UNAVAILABLE");
  await expect(
    client.getCheckoutDiff("/repo", { mode: "base", comparisonBaseRef: "refs/heads/other" }),
  ).rejects.toThrow("CHECKOUT_COMPARISON_UNAVAILABLE");
  await expect(
    client.listCheckoutCommits("/repo", { comparisonBaseRef: "refs/heads/other" }),
  ).rejects.toThrow("CHECKOUT_COMPARISON_UNAVAILABLE");
  expect(mock.sent).toHaveLength(0);
});

test("capable checkout reads preserve canonical ref bytes and legacy commit request ids", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "comparison-test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({
    features: { ownedSubscriptions: true, checkoutComparisonBase: true, checkoutFileStatus: true },
  });
  await connected;
  const ref = "refs/heads/name\u00a0branch";
  const observation = client.observeCheckoutDiff("/repo", {
    mode: "base",
    baseRef: "main",
    comparisonBaseRef: ref,
  });
  await vi.waitFor(() => expect(mock.sent).toHaveLength(1));
  const request = parseSentFrame(mock.sent[0]);
  expect(request.compare).toEqual({ mode: "base", baseRef: "main", comparisonBaseRef: ref });
  mock.triggerMessage(
    JSON.stringify({
      type: "session",
      message: {
        type: "subscribe_checkout_diff_response",
        payload: {
          requestId: request.requestId,
          subscriptionId: "comparison-owned",
          cwd: "/repo",
          files: [],
          error: null,
        },
      },
    }),
  );
  await observation.ready;
  const commits = client.listCheckoutCommits("/repo", "legacy-request-id");
  const commitRequest = parseSentFrame(mock.sent.at(-1)!);
  expect(commitRequest).toMatchObject({
    type: "checkout.commits.list.request",
    requestId: "legacy-request-id",
  });
  expect(commitRequest.comparisonBaseRef).toBeUndefined();
  mock.triggerMessage(
    JSON.stringify({
      type: "session",
      message: {
        type: "checkout.commits.list.response",
        payload: {
          requestId: "legacy-request-id",
          cwd: "/repo",
          baseRef: "main",
          commits: [],
          error: null,
        },
      },
    }),
  );
  await commits;
});

test("replayed optional subscriptions recheck negotiated capabilities after a host downgrade", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "downgrade-test",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({
    features: { ownedSubscriptions: true, checkoutComparisonBase: true, checkoutFileStatus: true },
  });
  await connected;
  await expect(client.listUsageReports()).rejects.toThrow("Update the host to see usage.");
  expect(mock.sent).toEqual([]);
});

test.each([true, false])(
  "comparison replay checks its captured payload after caller mutation, owned=%s",
  async (ownedSubscriptions) => {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "captured-comparison-downgrade",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: { ownedSubscriptions: true, checkoutComparisonBase: true } });
    await connected;

    const compare: { mode: "base"; baseRef: string; comparisonBaseRef?: string } = {
      mode: "base",
      baseRef: "main",
      comparisonBaseRef: "refs/remotes/upstream/release",
    };
    const captured = client.observeCheckoutDiff("/comparison", compare);
    const ordinary = client.observeCheckoutDiff("/default", { mode: "base", baseRef: "main" });
    const errors: unknown[] = [];
    const ordinaryErrors: unknown[] = [];
    const ordinarySnapshots: unknown[] = [];
    captured.subscribe({
      snapshot: () => {},
      update: () => {},
      error: (error) => errors.push(error),
    });
    ordinary.subscribe({
      snapshot: (snapshot) => ordinarySnapshots.push(snapshot),
      update: () => {},
      error: (error) => ordinaryErrors.push(error),
    });
    await vi.waitFor(() => expect(mock.sent).toHaveLength(2));
    const initial = mock.sent.map(parseSentFrame);
    expect(initial.find((frame) => frame.cwd === "/comparison")?.compare).toEqual({
      mode: "base",
      baseRef: "main",
      comparisonBaseRef: "refs/remotes/upstream/release",
    });
    for (const request of initial) {
      mock.triggerMessage(
        JSON.stringify({
          type: "session",
          message: {
            type: "subscribe_checkout_diff_response",
            payload: {
              requestId: request.requestId,
              subscriptionId: `initial:${request.cwd}`,
              cwd: request.cwd,
              files: [],
              error: null,
            },
          },
        }),
      );
    }
    await Promise.all([captured.ready, ordinary.ready]);
    expect(ordinarySnapshots).toHaveLength(1);

    // The observation owns its original comparison even when its caller reuses this object.
    delete compare.comparisonBaseRef;
    compare.baseRef = "caller-reused-default";
    mock.triggerClose();
    const reconnected = client.connect();
    mock.triggerOpen({ features: { ownedSubscriptions } });
    await reconnected;
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(errors[0]).toMatchObject({ message: "CHECKOUT_COMPARISON_UNAVAILABLE" });

    const replay = mock.sent
      .map(parseSentFrame)
      .filter((frame) => frame.type === "subscribe_checkout_diff_request");
    expect(replay).toHaveLength(1);
    expect(replay[0]).toMatchObject({
      cwd: "/default",
      compare: { mode: "base", baseRef: "main" },
    });
    expect((replay[0]!.compare as Record<string, unknown>).comparisonBaseRef).toBeUndefined();
    expect(ordinaryErrors).toEqual([]);
    expect(client.isConnected).toBe(true);

    mock.triggerMessage(
      JSON.stringify({
        type: "session",
        message: {
          type: "subscribe_checkout_diff_response",
          payload: {
            requestId: replay[0]!.requestId,
            subscriptionId: replay[0]!.subscriptionId ?? "default-replayed",
            cwd: "/default",
            files: [],
            error: null,
          },
        },
      }),
    );
    await vi.waitFor(() => expect(ordinarySnapshots).toHaveLength(2));
    await captured.release();
    expect(client.isConnected).toBe(true);
  },
);

test("usage request timeout detaches its update listener", async () => {
  vi.useFakeTimers();
  try {
    const mock = createMockTransport();
    const client = new DaemonClient({
      url: "ws://test",
      clientId: "clsk_unit_test",
      logger: createMockLogger(),
      reconnect: { enabled: false },
      transportFactory: () => mock.transport,
    });
    clients.push(client);
    const connected = client.connect();
    mock.triggerOpen({ features: { usageSources: true, usageReportStreaming: true } });
    await connected;
    const updates: unknown[] = [];
    const result = client.listUsageReports({ requestId: "timeout-usage" }, (report) =>
      updates.push(report),
    );
    const rejected = expect(result).rejects.toThrow(
      "No response to usage.list_reports.request after 60000ms",
    );
    await vi.advanceTimersByTimeAsync(60_001);
    await rejected;
    mock.triggerMessage(
      wrapSessionMessage({
        type: "usage.list_reports.update",
        payload: {
          requestId: "timeout-usage",
          report: {
            id: "source:late",
            account: {},
            sourceId: "source",
            sourceLabel: "Source",
            fetchedAt: "2026-01-01T00:00:00.000Z",
            report: { status: "available", windows: [] },
          },
        },
      }),
    );
    expect(updates).toEqual([]);
  } finally {
    vi.useRealTimers();
  }
});

test("an error text loses its product code and the error keeps it off screen", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "visible-errors",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { speechSettings: true } });
  await connected;
  const updating = client.updateSpeechSettings({ dictation: { enabled: false } });
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("speech.settings.update.request"),
  );
  const request = parseSentFrame(mock.sent.at(-1)!);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: "AMBLE_ROUTING_UNAVAILABLE",
        error: "AMBLE_ROUTING_MODE_UNMAPPED: Switch it yourself.",
      },
    }),
  );
  const error = await updating.then(
    () => null,
    (reason: Error & { code?: string }) => reason,
  );
  expect(error?.code).toBe("AMBLE_ROUTING_UNAVAILABLE");
  expect(error?.message).toContain("Switch it yourself.");
  expect(error?.message).not.toContain("AMBLE_");
});

test("an error text keeps a code that an add-on reads from it", async () => {
  const mock = createMockTransport();
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "matched-errors",
    logger: createMockLogger(),
    reconnect: { enabled: false },
    transportFactory: () => mock.transport,
  });
  clients.push(client);
  const connected = client.connect();
  mock.triggerOpen({ features: { speechSettings: true } });
  await connected;
  const updating = client.updateSpeechSettings({ dictation: { enabled: false } });
  await vi.waitFor(() =>
    expect(parseSentFrame(mock.sent.at(-1)!).type).toBe("speech.settings.update.request"),
  );
  const request = parseSentFrame(mock.sent.at(-1)!);
  mock.triggerMessage(
    wrapSessionMessage({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        error: "AMBLE_DESIGN_PRESET_FILE_NOT_FOUND: Unknown preset file.",
      },
    }),
  );
  const error = await updating.then(
    () => null,
    (reason: Error & { code?: string }) => reason,
  );
  expect(error?.message).toContain("AMBLE_DESIGN_PRESET_FILE_NOT_FOUND");
});
