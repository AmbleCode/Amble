// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { beforeAll, expect, test, vi } from "vitest";
import { exportPublicKey, generateKeyPair } from "@getpaseo/relay/e2ee";
import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { withLegacyCapabilityIds } from "@getpaseo/protocol/bots-compat-aliases";
import { DaemonClient, type DaemonTransport } from "./daemon-client";
import { LegacySubscriptions } from "./connection/legacy";
import type { ServerInfoStatusPayload, SessionOutboundMessage } from "@getpaseo/protocol/messages";

// RPC consumer fixtures prepare the same real dependency outside case timing.
beforeAll(async () => {
  await import("@getpaseo/protocol/validation/ws-outbound");
});

test("legacy handles preserve payload and top-level envelopes without mutating wire messages", () => {
  const legacy = new LegacySubscriptions(
    { features: { workspaceMultiplicity: true } } as ServerInfoStatusPayload,
    async () => {},
    undefined,
  );
  const first = legacy.start({
    type: "session.events.set_subscription.request",
    events: ["agent_attention_required"],
  });
  const second = legacy.start({
    type: "session.events.set_subscription.request",
    events: ["agent_attention_required"],
  });
  const browser = legacy.start({ type: "browser.host.register.request" });
  const payload = Object.freeze({
    agentId: "agent",
    reason: "finished" as const,
    timestamp: "2026-09-19T00:00:00Z",
    shouldNotify: true,
    subscriptionId: "wire-handle",
  });
  const nested = Object.freeze({ type: "agent_attention_required" as const, payload });
  const command = Object.freeze({ command: "list_tabs" as const, args: {} });
  const flat = Object.freeze({
    type: "browser.automation.execute.request" as const,
    requestId: "request",
    subscriptionId: "wire-handle",
    command,
  });
  const received: SessionOutboundMessage[] = [];
  legacy.receive(nested, (message) => received.push(message));
  legacy.receive(flat, (message) => received.push(message));
  expect(received).toEqual([
    { ...nested, payload: { ...payload, subscriptionId: first.id } },
    { ...nested, payload: { ...payload, subscriptionId: second.id } },
    { ...flat, subscriptionId: browser.id },
  ]);
  expect(nested.payload).toBe(payload);
  expect(nested.payload.subscriptionId).toBe("wire-handle");
  expect(flat.subscriptionId).toBe("wire-handle");
  expect(received[2]).not.toHaveProperty("payload");
  expect(received[2]).toHaveProperty("command", command);
});

function connection(
  options: {
    acknowledgeSubscriptions?: boolean;
    ownedSubscriptions?: boolean;
    ownedCapability?: boolean;
    teamsPeopleCapability?: boolean;
    pluginDictationAudioCapability?: boolean;
    pluginTerminalAppearanceCapability?: boolean;
    workspaceMultiplicity?: boolean;
    broadcasts?: boolean;
    browserHost?: { hostKind: string; supportedCommands: string[] };
    acknowledgeTimelineReads?: boolean;
    timelineFreshnessCheck?: boolean;
    workspaceArchiveWarnings?: boolean;
  } = {},
) {
  const sent: Array<{
    type: string;
    capabilities?: Record<string, unknown>;
    message?: {
      type: string;
      requestId?: string;
      agentIds?: string[];
      events?: string[];
      subscriptionId?: string;
    };
  }> = [];
  let receive = (_data: unknown) => {};
  let open: (() => void) | null = null;
  let acknowledgeRegistration!: () => void;
  let registered = new Promise<void>((resolve) => {
    acknowledgeRegistration = resolve;
  });
  let closed = (_event?: unknown) => {};
  const transport: DaemonTransport = {
    send(data) {
      const frame = JSON.parse(String(data));
      sent.push(frame);
      if (frame.type === "hello") {
        receive(
          JSON.stringify({
            type: "session",
            message: {
              type: "status",
              payload: {
                status: "server_info",
                serverId: "test",
                hostname: null,
                version: null,
                features: {
                  ...(options.ownedSubscriptions === false ? {} : { ownedSubscriptions: true }),
                  workspaceMultiplicity: options.workspaceMultiplicity ?? true,
                  selectiveAgentTimeline: !options.broadcasts,
                  explicitEventSubscriptions: !options.broadcasts,
                  timelineFreshnessCheck: options.timelineFreshnessCheck === true,
                  ...(options.workspaceArchiveWarnings ? { workspaceArchiveWarnings: true } : {}),
                },
              },
            },
          }),
        );
      } else if (
        options.acknowledgeSubscriptions !== false &&
        frame.type === "session" &&
        frame.message.type.endsWith("set_subscription.request")
      ) {
        receive(
          JSON.stringify({
            type: "session",
            message: {
              type: frame.message.type.replace(".request", ".response"),
              payload: {
                requestId: frame.message.requestId,
                agentIds: frame.message.agentIds,
                subscriptionId: `server-${sent.length}`,
              },
            },
          }),
        );
      }
      if (
        frame.message?.type === "fetch_agent_timeline_request" &&
        options.acknowledgeTimelineReads !== false
      ) {
        receive(
          JSON.stringify({
            type: "session",
            message: timelinePage(frame.message.requestId, "epoch", 0),
          }),
        );
      }
      if (frame.message?.type === "subscription.release.request") {
        receive(
          JSON.stringify({
            type: "session",
            message: {
              type: "subscription.release.response",
              payload: {
                requestId: frame.message.requestId,
                subscriptionId: frame.message.subscriptionId,
              },
            },
          }),
        );
      }
    },
    close() {},
    onMessage(handler) {
      receive = (data) => handler(data, typeof data !== "string");
      acknowledgeRegistration();
      return () => {};
    },
    onOpen(handler) {
      open = handler;
      return () => {};
    },
    onClose(handler) {
      closed = handler;
      return () => {};
    },
    onError() {
      return () => {};
    },
  };
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "test",
    capabilities: {
      [CLIENT_CAPS.browserHost]: options.browserHost,
      ...(options.teamsPeopleCapability === undefined
        ? {}
        : { [CLIENT_CAPS.teamsPeople]: options.teamsPeopleCapability }),
      ...(options.pluginDictationAudioCapability === undefined
        ? {}
        : { [CLIENT_CAPS.pluginDictationAudio]: options.pluginDictationAudioCapability }),
      ...(options.pluginTerminalAppearanceCapability === undefined
        ? {}
        : { [CLIENT_CAPS.pluginTerminalAppearance]: options.pluginTerminalAppearanceCapability }),
      ...(options.ownedCapability === undefined
        ? {}
        : { [CLIENT_CAPS.ownedSubscriptions]: options.ownedCapability }),
    },
    transportFactory: () => transport,
    reconnect: { enabled: false },
  });
  return {
    client,
    sent,
    open: async () => {
      await registered;
      if (!open) throw new Error("The transport has not registered its open callback");
      // A reconnect must acknowledge a new registration, not reuse old readiness.
      registered = new Promise<void>((resolve) => {
        acknowledgeRegistration = resolve;
      });
      open();
    },
    disconnect: () => closed(),
    receive: (message: unknown) => receive(JSON.stringify({ type: "session", message })),
  };
}

test("a plain client advertises every protocol capability and no host-owned capabilities", async () => {
  const h = connection();
  try {
    const ready = h.client.connect();
    await h.open();
    await ready;
    const {
      browserHost: _browser,
      teamsPeople: _people,
      pluginDictationAudio: _dictation,
      pluginTerminalAppearance: _appearance,
      pluginChords: _chords,
      pluginHostSidebar: _hostSidebar,
      frameCodecs: _frameCodecs,
      projectlessWorkspaces: _projectlessWorkspaces,
      workspaceArchiveWarnings: _workspaceArchiveWarnings,
      providerSubagentArchive: _providerSubagentArchive,
      providerCopyRemoval: _providerCopyRemoval,
      ...protocolCapabilities
    } = CLIENT_CAPS;
    // Every new capability needs a deliberate default or a host-owned exception.
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.browserHost);
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.teamsPeople);
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.pluginDictationAudio);
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.pluginTerminalAppearance);
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.pluginChords);
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.pluginHostSidebar);
    // Only a screen that says what removing a provider deletes may claim it.
    expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.providerCopyRemoval);
    // COMPAT(botsWireNames): the hello also carries each renamed capability's 0.2.3 spelling,
    // so a 0.2.3 host still sees what this client supports. The set is exact, not a subset.
    expect(h.sent[0].capabilities).toEqual(
      withLegacyCapabilityIds(
        Object.fromEntries(Object.values(protocolCapabilities).map((key) => [key, true])),
      ),
    );
  } finally {
    await h.client.close();
  }
});

test.each([true, false])(
  "terminal appearance capability is advertised only as the caller explicitly supplies %s",
  async (enabled) => {
    const h = connection({ pluginTerminalAppearanceCapability: enabled });
    try {
      const ready = h.client.connect();
      await h.open();
      await ready;
      expect(h.sent).toHaveLength(1);
      expect(h.sent[0].capabilities?.[CLIENT_CAPS.pluginTerminalAppearance]).toBe(enabled);
      expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.pluginDictationAudio);
      expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.teamsPeople);
      expect(h.sent[0].capabilities?.[CLIENT_CAPS.helloRejection]).toBe(true);
    } finally {
      await h.client.close();
    }
  },
);

test.each([true, false])(
  "People capability is advertised only as the caller explicitly supplies %s",
  async (enabled) => {
    const h = connection({ teamsPeopleCapability: enabled });
    try {
      const ready = h.client.connect();
      await h.open();
      await ready;
      expect(h.sent).toHaveLength(1);
      expect(h.sent[0].capabilities?.[CLIENT_CAPS.teamsPeople]).toBe(enabled);
      expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.browserHost);
      expect(h.sent[0].capabilities?.[CLIENT_CAPS.helloRejection]).toBe(true);
    } finally {
      await h.client.close();
    }
  },
);

test.each([true, false])(
  "dictation audio capability is advertised only as the caller explicitly supplies %s",
  async (enabled) => {
    const h = connection({ pluginDictationAudioCapability: enabled });
    try {
      const ready = h.client.connect();
      await h.open();
      await ready;
      expect(h.sent).toHaveLength(1);
      expect(h.sent[0].capabilities?.[CLIENT_CAPS.pluginDictationAudio]).toBe(enabled);
      expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.browserHost);
      expect(h.sent[0].capabilities).not.toHaveProperty(CLIENT_CAPS.teamsPeople);
      expect(h.sent[0].capabilities?.[CLIENT_CAPS.helloRejection]).toBe(true);
    } finally {
      await h.client.close();
    }
  },
);

test("SDK timelines have independent lifetimes and fresh IDs on reconnect", async () => {
  const { createPaseoApi } = await import("./index");
  const h = connection();
  const api = createPaseoApi(h.client);
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const a = api.agents.ref("a").timeline.subscribe(() => {});
    const same = api.agents.ref("a").timeline.subscribe(() => {});
    const b = api.agents.ref("b").timeline.subscribe(() => {});
    await Promise.all([a.ready, same.ready, b.ready]);
    expect(new Set([a.subscriptionId, same.subscriptionId, b.subscriptionId]).size).toBe(3);
    const memberships = () =>
      h.sent
        .filter((frame) => frame.message?.type === "agent.timeline.set_subscription.request")
        .map((frame) => frame.message?.agentIds);
    expect(memberships()).toEqual([["a"], ["a"], ["b"]]);
    await a.release();
    await same.release();
    const previousId = b.subscriptionId;
    h.disconnect();
    const reconnecting = h.client.connect();
    await h.open();
    await reconnecting;
    await expect.poll(() => b.subscriptionId).not.toBe(previousId);
    expect(memberships()).toEqual([["a"], ["a"], ["b"], ["b"]]);
    await b.release();
  } finally {
    await api.dispose();
    await h.client.close();
  }
});

test("SDK subscribers receive timeline replacement instead of silently losing history", async () => {
  const { createPaseoApi } = await import("./index");
  const h = connection();
  const received: unknown[] = [];
  try {
    const ready = h.client.connect();
    await h.open();
    await ready;
    const off = createPaseoApi(h.client)
      .agents.ref("agent")
      .timeline.subscribe((event) => received.push(event));
    await off.ready;
    h.receive({
      type: "agent.timeline.replacement",
      payload: { agentId: "agent", epoch: "next", subscriptionId: off.subscriptionId },
    });
    expect(received).toEqual([{ agentId: "agent", event: { type: "replacement", epoch: "next" } }]);
    off();
  } finally {
    await h.client.close();
  }
});

test("SDK subscribers receive a conversation rewind as a retired range", async () => {
  const { createPaseoApi } = await import("./index");
  const h = connection();
  const received: unknown[] = [];
  try {
    const ready = h.client.connect();
    h.open();
    await ready;
    const off = createPaseoApi(h.client)
      .agents.ref("agent")
      .timeline.subscribe((event) => received.push(event));
    await off.ready;
    h.receive({
      type: "agent.timeline.rewind",
      payload: {
        agentId: "agent",
        epoch: "epoch-1",
        seq: 12,
        retireFromSeq: 7,
        subscriptionId: off.subscriptionId,
      },
    });
    expect(received).toEqual([
      { agentId: "agent", event: { type: "rewind", epoch: "epoch-1", seq: 12, retireFromSeq: 7 } },
    ]);
    off();
  } finally {
    await h.client.close();
  }
});

test("local listeners create no demand before or after reconnect", async () => {
  const h = connection();
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const off = h.client.on("project.update", () => {});
    h.disconnect();
    const reconnecting = h.client.connect();
    await h.open();
    await reconnecting;
    expect(h.sent.filter((frame) => frame.type === "session")).toEqual([]);
    off();
  } finally {
    await h.client.close();
  }
});

test("provider reference hydration preserves independent owners and drops released work", async () => {
  const h = connection();
  const updates: string[] = [];
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const a = h.client.observeEvents(["providers_snapshot_update"]);
    const b = h.client.observeEvents(["providers_snapshot_update"]);
    await Promise.all([a.ready, b.ready]);
    for (const owner of [a, b])
      owner.subscribe({
        snapshot: () => {},
        update: (message) => {
          if (message.type === "providers_snapshot_update")
            updates.push(message.payload.subscriptionId!);
        },
      });
    const payload = {
      entries: [],
      snapshotHash: "catalog",
      generatedAt: "2026-09-08T00:00:00.000Z",
    };
    for (const owner of [a, b])
      h.receive({
        type: "providers_snapshot_update",
        payload: { ...payload, subscriptionId: owner.subscriptionId },
      });
    const requests = h.sent.filter(
      (frame) => frame.message?.type === "get_providers_snapshot_request",
    );
    expect(requests).toHaveLength(2);
    await a.release();
    for (const request of requests)
      h.receive({
        type: "get_providers_snapshot_response",
        payload: {
          ...payload,
          requestId: request.message!.requestId,
          compactSnapshot: { entries: [], thinkingSets: [] },
        },
      });
    await expect.poll(() => updates).toEqual([b.subscriptionId]);
    await b.release();
  } finally {
    await h.client.close();
  }
});

test("timeline readiness and updates belong to the acknowledged handle", async () => {
  const h = connection({ acknowledgeSubscriptions: false });
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const a = h.client.subscribeAgentTimeline("agent", () => {});
    const b = h.client.subscribeAgentTimeline("agent", () => {});
    const requests = h.sent.filter(
      (frame) => frame.message?.type === "agent.timeline.set_subscription.request",
    );
    let bReady = false;
    void b.ready.then(() => {
      bReady = true;
      return undefined;
    });
    h.receive({
      type: "agent.timeline.set_subscription.response",
      payload: {
        requestId: requests[0].message!.requestId,
        agentIds: ["agent"],
        subscriptionId: "a",
      },
    });
    await a.ready;
    expect(bReady).toBe(false);
    h.receive({
      type: "agent.timeline.set_subscription.response",
      payload: {
        requestId: requests[1].message!.requestId,
        agentIds: ["agent"],
        subscriptionId: "b",
      },
    });
    await b.ready;
    await a.release();
    await b.release();
  } finally {
    await h.client.close();
  }
});

test("timeline readiness remains pending before connect and rejects when released", async () => {
  const h = connection();
  try {
    const release = h.client.subscribeAgentTimeline("agent", () => {});
    const canceled = h.client.subscribeAgentTimeline("canceled", () => {});
    canceled();
    await expect(canceled.ready).rejects.toThrow("released");
    let established = false;
    void release.ready.then(() => {
      return (established = true);
    });
    await Promise.resolve();
    expect(established).toBe(false);
    expect(h.sent).toEqual([]);
    const connect = h.client.connect();
    await h.open();
    await connect;
    await release.ready;
    expect(established).toBe(true);
    release();
  } finally {
    await h.client.close();
  }
});

test("passive provider listeners never hydrate unowned references", async () => {
  const h = connection();
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const off = h.client.on("providers_snapshot_update", () => {});
    h.receive({
      type: "providers_snapshot_update",
      payload: { entries: [], snapshotHash: "updated", generatedAt: "2026-09-08T00:00:00.000Z" },
    });
    h.disconnect();
    off();
    const reconnecting = h.client.connect();
    await h.open();
    await reconnecting;
    expect(h.sent.filter((frame) => frame.type === "session")).toEqual([]);
  } finally {
    await h.client.close();
  }
});

test("failed terminal bootstrap reports the domain error without reconnecting or retaining a route", async () => {
  const h = connection();
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const terminal = h.client.observeTerminal("missing-terminal", () => {});
    const request = h.sent.at(-1)!.message!;
    h.receive({
      type: "subscribe_terminal_response",
      payload: {
        requestId: request.requestId,
        terminalId: "missing-terminal",
        error: "Terminal not found",
      },
    });
    await expect(terminal.ready).rejects.toThrow("Terminal not found");
    await terminal.release();
    expect(terminal.subscriptionId).toBeNull();
    expect(h.client.isConnected).toBe(true);
    expect(
      h.sent.filter((frame) => frame.message?.type === "subscription.release.request"),
    ).toEqual([]);
  } finally {
    await h.client.close();
  }
});

test("older hosts share event demand on one connection and release only their own listeners", async () => {
  const h = connection({ ownedSubscriptions: false });
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const first = h.client.observeEvents(["project.update"]);
    const second = h.client.observeEvents(["project.update"]);
    await Promise.all([first.ready, second.ready]);
    const received: string[] = [];
    first.subscribe({ snapshot: () => {}, update: () => received.push("first") });
    second.subscribe({ snapshot: () => {}, update: () => received.push("second") });
    h.receive({ type: "project.update", payload: { kind: "remove", projectId: "project" } });
    expect(received).toEqual(["first", "second"]);
    await first.release();
    h.receive({ type: "project.update", payload: { kind: "remove", projectId: "project" } });
    expect(received).toEqual(["first", "second", "second"]);
    expect(h.sent.at(-1)?.message?.events).toEqual(["project.update"]);
    await second.release();
    expect(h.sent.at(-1)?.message?.events).toEqual([]);
    expect(h.sent.filter((frame) => frame.type === "hello")).toHaveLength(1);
    expect(
      h.sent.filter((frame) => frame.message?.type === "subscription.release.request"),
    ).toEqual([]);
  } finally {
    await h.client.close();
  }
});

test("invalid observation input rejects without reconnecting the transport", async () => {
  const h = connection();
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const invalid = h.client.observeAgents({ page: { limit: -1 } });
    await expect(invalid.ready).rejects.toThrow();
    await invalid.release();
    expect(h.client.isConnected).toBe(true);
    expect(h.sent.filter((frame) => frame.message?.type === "fetch_agents_request")).toHaveLength(
      0,
    );
  } finally {
    await h.client.close();
  }
});

test("a timed-out subscription rejects and cannot replay on reconnect", async () => {
  const h = connection();
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const observation = h.client.observeAgents({ timeout: 10 });
    await expect(observation.ready).rejects.toMatchObject({ code: "DAEMON_REQUEST_TIMEOUT" });
    await observation.release();
    const reconnecting = h.client.connect();
    await h.open();
    await reconnecting;
    expect(h.sent.filter((frame) => frame.message?.type === "fetch_agents_request")).toHaveLength(
      1,
    );
  } finally {
    await h.client.close();
  }
});

function timelinePage(requestId: string | undefined, epoch: string, seq: number) {
  return {
    type: "fetch_agent_timeline_response",
    payload: {
      requestId,
      agentId: "agent",
      agent: null,
      direction: "before",
      projection: "projected",
      epoch,
      reset: false,
      staleCursor: false,
      gap: false,
      window: { minSeq: 1, maxSeq: seq, nextSeq: seq + 1 },
      startCursor: { epoch, seq },
      endCursor: { epoch, seq },
      hasOlder: seq > 1,
      hasNewer: false,
      error: null,
      entries: seq
        ? [
            {
              provider: "codex",
              item: { type: "user_message", text: `persisted-${epoch}-${seq}` },
              timestamp: new Date(0).toISOString(),
              seqStart: seq,
              seqEnd: seq,
              sourceSeqRanges: [{ startSeq: seq, endSeq: seq }],
              collapsed: [],
            },
          ]
        : [],
    },
  };
}

test.each([
  { name: "modern", ownedSubscriptions: true, broadcasts: false },
  { name: "legacy selective", ownedSubscriptions: false, broadcasts: false },
  { name: "legacy broadcast", ownedSubscriptions: false, broadcasts: true },
])("$name timelines restore live delivery without requesting history", async (mode) => {
  const { createPaseoApi } = await import("./index");
  const h = connection(mode);
  const api = createPaseoApi(h.client);
  const received: import("./index").PaseoAgentTimelineEvent[][] = [[], [], []];
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const owners = received.map((events) =>
      api.agents.ref("agent").timeline.subscribe((event) => events.push(event)),
    );
    await Promise.all(owners.map((owner) => owner.ready));
    expect(received).toEqual([[], [], []]);
    for (let cycle = 0; cycle < 2; cycle++) {
      const oldIds = owners.map((owner) => owner.subscriptionId);
      h.disconnect();
      await owners[2].release();
      const reconnected = h.client.connect();
      await h.open();
      await reconnected;
      await expect.poll(() => owners[0].subscriptionId).not.toBe(oldIds[0]);
      expect(
        h.sent.filter((frame) => frame.message?.type === "fetch_agent_timeline_request"),
      ).toEqual([]);
      for (const index of [0, 1]) {
        expect(owners[index].subscriptionId).not.toBeNull();
        expect(received[index].at(-1)).toEqual({
          agentId: "agent",
          subscriptionId: owners[index].subscriptionId,
          event: { type: "subscription_restored" },
        });
      }
      const live = {
        agentId: "agent",
        timestamp: new Date(0).toISOString(),
        event: { type: "turn_completed", provider: "codex" },
      };
      if (mode.ownedSubscriptions) {
        for (const owner of owners.slice(0, 2))
          h.receive({
            type: "agent_stream",
            payload: { ...live, subscriptionId: owner.subscriptionId },
          });
      } else h.receive({ type: "agent_stream", payload: live });
      for (const events of received.slice(0, 2))
        expect(events.map((update) => update.event.type)).toEqual(
          Array.from({ length: cycle + 1 }, () => [
            "subscription_restored",
            "turn_completed",
          ]).flat(),
        );
      expect(received[2]).toEqual([]);
    }
  } finally {
    await api.dispose();
    await h.client.close();
  }
});

test("a consumer chooses its recovery cursor and a failed read leaves live delivery active", async () => {
  const { createPaseoApi } = await import("./index");
  const h = connection({ acknowledgeTimelineReads: false });
  const api = createPaseoApi(h.client);
  const received: import("./index").PaseoAgentTimelineEvent[] = [];
  let read: Promise<unknown> | undefined;
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const timeline = api.agents.ref("agent").timeline;
    const owner = timeline.subscribe((message) => {
      received.push(message);
      if (message.event.type === "subscription_restored") {
        read = timeline.refetch({
          direction: "after",
          cursor: { epoch: "cached", seq: 42 },
          limit: 7,
        });
        void read.catch(() => {});
      }
    });
    await owner.ready;
    h.disconnect();
    const reconnected = h.client.connect();
    await h.open();
    await reconnected;
    await expect.poll(() => read !== undefined).toBe(true);
    const requests = h.sent.filter(
      (frame) => frame.message?.type === "fetch_agent_timeline_request",
    );
    expect(requests).toHaveLength(1);
    expect(requests[0].message).toMatchObject({
      direction: "after",
      cursor: { epoch: "cached", seq: 42 },
      limit: 7,
    });
    // A slow consumer-owned history read must not buffer or filter live events.
    for (let seq = 43; seq < 173; seq++)
      h.receive({
        type: "agent_stream",
        payload: {
          agentId: "agent",
          subscriptionId: owner.subscriptionId,
          seq,
          epoch: "cached",
          timestamp: new Date(0).toISOString(),
          event: { type: "turn_completed", provider: "codex" },
        },
      });
    expect(received).toHaveLength(131);
    h.receive({
      type: "agent.timeline.replacement",
      payload: { agentId: "agent", subscriptionId: owner.subscriptionId, epoch: "new" },
    });
    expect(received.at(-1)?.event).toEqual({ type: "replacement", epoch: "new" });
    const page = timelinePage(requests[0].message?.requestId, "cached", 42);
    h.receive({ ...page, payload: { ...page.payload, error: "History unavailable" } });
    await expect(read).rejects.toThrow("History unavailable");
    expect(owner.subscriptionId).not.toBeNull();
    expect(received.some((message) => message.event.type === "error")).toBe(false);
    expect(
      h.sent.filter((frame) => frame.message?.type === "fetch_agent_timeline_request"),
    ).toHaveLength(1);
    await owner.release();
  } finally {
    await api.dispose();
    await h.client.close();
  }
});

test("subscription-restored notification waits for the new membership acknowledgement", async () => {
  const h = connection({ acknowledgeSubscriptions: false });
  const received: unknown[] = [];
  const acknowledge = (id: string) =>
    h.receive({
      type: "agent.timeline.set_subscription.response",
      payload: {
        agentIds: ["agent"],
        requestId: h.sent.at(-1)?.message?.requestId,
        subscriptionId: id,
      },
    });
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const owner = h.client.subscribeAgentTimeline("agent", (message) => received.push(message));
    acknowledge("first");
    await owner.ready;
    h.disconnect();
    const reconnected = h.client.connect();
    await h.open();
    await reconnected;
    expect(received).toEqual([]);
    acknowledge("second");
    expect(received).toEqual([
      {
        type: "agent.timeline.subscription_restored",
        payload: { agentId: "agent", subscriptionId: "second" },
      },
    ]);
    await owner.release();
  } finally {
    await h.client.close();
  }
});

function legacyAgent(input: {
  id: string;
  cwd: string;
  status?: "idle" | "running";
  updatedAt?: string;
  projectRoot?: string;
}) {
  const updatedAt = input.updatedAt ?? "2026-06-18T10:00:00.000Z";
  return {
    agent: {
      id: input.id,
      provider: "mock",
      cwd: input.cwd,
      model: null,
      createdAt: updatedAt,
      updatedAt,
      lastUserMessageAt: null,
      status: input.status ?? "idle",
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
      pendingPermissions: [],
      persistence: null,
      title: null,
      labels: {},
    },
    project: {
      projectKey: "/repo",
      projectName: "repo",
      workspaceName: "app",
      checkout: {
        cwd: input.cwd,
        isGit: true,
        currentBranch: "main",
        remoteUrl: "git@example.com:repo/app.git",
        worktreeRoot: input.cwd,
        isPaseoOwnedWorktree: false,
        mainRepoRoot: input.projectRoot ?? "/repo",
      },
    },
  };
}

test.each([
  { cwd: "/repo/app", id: "/repo/app", root: "/repo" },
  { cwd: "C:\\repo\\app", id: "C:/repo/app", root: "C:\\repo" },
  { cwd: "C:\\", id: "C:", root: "C:\\" },
  { cwd: "C:/", id: "C:", root: "C:/" },
  { cwd: "\\\\server\\share\\", id: "//server/share", root: "\\\\server\\share\\" },
  { cwd: "\\\\?\\C:\\repo\\app", id: "//?/C:/repo/app", root: "\\\\?\\C:\\repo" },
  { cwd: "/repo/trailing space ", id: "/repo/trailing space", root: "/repo/ " },
  { cwd: "/repo/back\\slash", id: "/repo/back/slash", root: "/repo" },
  { cwd: "/repo/app////", id: "/repo/app", root: "/repo" },
  { cwd: "////", id: "/", root: "/" },
])(
  "old workspaces preserve daemon filesystem paths ($cwd) and stable IDs",
  async ({ cwd, id, root }) => {
    const h = connection({ ownedSubscriptions: false, workspaceMultiplicity: false });
    try {
      const connecting = h.client.connect();
      await h.open();
      await connecting;
      const workspaces = h.client.observeWorkspaces();
      const request = h.sent.at(-1)!.message!;
      expect(request.type).toBe("fetch_agents_request");
      h.receive({
        type: "fetch_agents_response",
        payload: {
          requestId: request.requestId,
          entries: [legacyAgent({ id: "agent", cwd, projectRoot: root, status: "idle" })],
          pageInfo: { hasMore: false, nextCursor: null, prevCursor: null },
        },
      });
      expect((await workspaces.ready).entries).toEqual([
        expect.objectContaining({
          id,
          workspaceDirectory: cwd,
          projectRootPath: root,
          projectId: "/repo",
          status: "done",
        }),
      ]);
      const updates: unknown[] = [];
      workspaces.subscribe({ snapshot: () => {}, update: (message) => updates.push(message) });
      const changed = legacyAgent({ id: "agent", cwd, projectRoot: root, status: "running" });
      h.receive({ type: "agent_update", payload: { kind: "upsert", ...changed } });
      expect(updates).toEqual([
        expect.objectContaining({
          type: "workspace_update",
          payload: expect.objectContaining({
            kind: "upsert",
            workspace: expect.objectContaining({
              id,
              workspaceDirectory: cwd,
              projectRootPath: root,
              status: "running",
            }),
          }),
        }),
      ]);
      const fetching = h.client.fetchAgent("agent");
      const detail = h.sent.at(-1)!.message!;
      h.receive({
        type: "fetch_agent_response",
        payload: { requestId: detail.requestId, ...changed, error: null },
      });
      expect((await fetching).agent?.workspaceId).toBe(id);
      expect(h.sent.filter((frame) => frame.type === "hello")).toHaveLength(1);
      await workspaces.release();
    } finally {
      await h.client.close();
    }
  },
);

test("legacy workspace pages contain only that page's groups and retain earlier live state", async () => {
  const h = connection({ ownedSubscriptions: false, workspaceMultiplicity: false });
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const workspaces = h.client.observeWorkspaces();
    h.receive({
      type: "fetch_agents_response",
      payload: {
        requestId: h.sent.at(-1)!.message!.requestId,
        entries: [legacyAgent({ id: "first", cwd: "/first", status: "running" })],
        pageInfo: { hasMore: true, nextCursor: "next-page", prevCursor: null },
      },
    });
    const first = await workspaces.ready;
    const next = h.client.fetchWorkspaces({
      page: { cursor: first.pageInfo.nextCursor!, limit: 1 },
    });
    h.receive({
      type: "fetch_agents_response",
      payload: {
        requestId: h.sent.at(-1)!.message!.requestId,
        entries: [legacyAgent({ id: "second", cwd: "/second" })],
        pageInfo: { hasMore: false, nextCursor: null, prevCursor: "previous-page" },
      },
    });
    const second = await next;
    expect([...first.entries, ...second.entries].map((workspace) => workspace.id)).toEqual([
      "/first",
      "/second",
    ]);
    const updates: unknown[] = [];
    workspaces.subscribe({ snapshot: () => {}, update: (message) => updates.push(message) });
    // Earlier pages must remain in the aggregate: this idle sibling cannot
    // replace the running status of the first workspace.
    h.receive({
      type: "agent_update",
      payload: { kind: "upsert", ...legacyAgent({ id: "sibling", cwd: "/first" }) },
    });
    expect(updates).toEqual([]);
    h.receive({ type: "agent_update", payload: { kind: "remove", agentId: "first" } });
    expect(updates).toEqual([
      expect.objectContaining({
        type: "workspace_update",
        payload: expect.objectContaining({
          kind: "upsert",
          workspace: expect.objectContaining({ id: "/first", status: "done" }),
        }),
      }),
    ]);
    await workspaces.release();
  } finally {
    await h.client.close();
  }
});

test("old attention stream events reach the current notification interface", async () => {
  const h = connection({ ownedSubscriptions: false });
  try {
    const connecting = h.client.connect();
    await h.open();
    await connecting;
    const observation = h.client.observeEvents(["agent_attention_required"]);
    await observation.ready;
    const received: unknown[] = [];
    observation.subscribe({ snapshot: () => {}, update: (message) => received.push(message) });
    h.receive({
      type: "agent_stream",
      payload: {
        agentId: "agent",
        timestamp: "2026-09-11T00:00:00Z",
        event: {
          type: "attention_required",
          provider: "mock",
          reason: "finished",
          timestamp: "2026-09-11T00:00:00Z",
          shouldNotify: true,
        },
      },
    });
    expect(received).toEqual([
      {
        type: "agent_attention_required",
        payload: {
          agentId: "agent",
          reason: "finished",
          timestamp: "2026-09-11T00:00:00Z",
          shouldNotify: true,
          subscriptionId: observation.subscriptionId,
        },
      },
    ]);
    await observation.release();
  } finally {
    await h.client.close();
  }
});

test("timeline cursors reach only hosts that answer freshness", async () => {
  const cursors = { agent: { epoch: "epoch-1", seq: 9 } };
  const sentCursors = async (timelineFreshnessCheck: boolean) => {
    const h = connection({ timelineFreshnessCheck });
    try {
      const connected = h.client.connect();
      h.open();
      await connected;
      const observation = h.client.observeTimeline(["agent"], { cursors });
      await observation.ready;
      await observation.release();
      return h.sent.find(
        (frame) => frame.message?.type === "agent.timeline.set_subscription.request",
      )?.message;
    } finally {
      await h.client.close();
    }
  };

  expect(await sentCursors(true)).toMatchObject({ cursors });
  expect(await sentCursors(false)).not.toHaveProperty("cursors");
});

test("broadcast-only hosts expose local timeline readiness without sending an unsupported RPC", async () => {
  const h = connection({ ownedSubscriptions: false, broadcasts: true });
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const observation = h.client.observeTimeline(["agent"]);
    expect(await observation.ready).toEqual({
      agentIds: ["agent"],
      requestId: expect.any(String),
      subscriptionId: observation.subscriptionId,
    });
    expect(h.sent).toHaveLength(1);
    await observation.release();
    expect(h.sent).toHaveLength(1);
  } finally {
    await h.client.close();
  }
});

test("old browser hosting requires the registration sent in hello", async () => {
  const h = connection({ ownedSubscriptions: false });
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const observation = h.client.registerBrowserHost({
      hostKind: "test",
      supportedCommands: ["list_tabs"],
    });
    await expect(observation.ready).rejects.toThrow("browser_host");
    expect(h.sent).toHaveLength(1);
  } finally {
    await h.client.close();
  }
});

test("old timeline observers retain shared membership and restore surviving interests", async () => {
  const h = connection({ ownedSubscriptions: false });
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const app = h.client.observeTimeline(["app"]);
    const plugin = h.client.observeTimeline(["plugin"]);
    await Promise.all([app.ready, plugin.ready]);
    expect(h.sent.at(-1)?.message?.agentIds).toEqual(["app", "plugin"]);
    await plugin.release();
    expect(h.sent.at(-1)?.message?.agentIds).toEqual(["app"]);
    h.disconnect();
    const reconnecting = h.client.connect();
    await h.open();
    await reconnecting;
    await expect.poll(() => h.sent.at(-1)?.message?.agentIds).toEqual(["app"]);
    await app.release();
    expect(h.sent.at(-1)?.message?.agentIds).toEqual([]);
    expect(h.sent.some((frame) => frame.message?.type === "subscription.release.request")).toBe(
      false,
    );
  } finally {
    await h.client.close();
  }
});

test("old browser hosts attach to their hello registration without another connection", async () => {
  const registration = {
    hostKind: "desktop app",
    supportedCommands: ["list_tabs"] as ["list_tabs"],
  };
  const h = connection({ ownedSubscriptions: false, browserHost: registration });
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const observation = h.client.registerBrowserHost(registration);
    expect(await observation.ready).toEqual({
      requestId: expect.any(String),
      subscriptionId: observation.subscriptionId,
    });
    await observation.release();
    expect(h.sent).toHaveLength(1);
  } finally {
    await h.client.close();
  }
});

test("delivery follows the negotiated client capability as well as the server feature", async () => {
  const h = connection({ ownedCapability: false });
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const observation = h.client.observeEvents(["project.update"]);
    expect((await observation.ready).subscriptionId).toMatch(/^legacy:/);
    await observation.release();
    expect(h.sent.at(-1)?.message).toMatchObject({
      type: "session.events.set_subscription.request",
      events: [],
    });
  } finally {
    await h.client.close();
  }
});

test("subscribeFile returns its initial version without calling the change callback", async () => {
  const h = connection();
  try {
    const connected = h.client.connect();
    await h.open();
    await connected;
    const changes: unknown[] = [];
    const initial = { status: "missing" as const, cwd: "/repo", path: "file.txt" };
    const subscribing = h.client.subscribeFile({ cwd: "/repo", path: "file.txt" }, (value) =>
      changes.push(value),
    );
    h.receive({
      type: "fs.file.subscribe.response",
      payload: {
        requestId: h.sent.at(-1)!.message!.requestId,
        subscriptionId: "file-owner",
        initial,
      },
    });
    const file = await subscribing;
    expect(file.initial).toEqual(initial);
    expect(changes).toEqual([]);
    const version = {
      status: "ready",
      cwd: "/repo",
      path: "file.txt",
      size: 1,
      modifiedAt: "2026-09-11T00:00:00Z",
    };
    h.receive({ type: "fs.file.update", payload: { subscriptionId: "file-owner", version } });
    expect(changes).toEqual([version]);
    await file.unsubscribe();
  } finally {
    await h.client.close();
  }
});

test("enabled E2EE encrypts whatever the URL looks like and never sends a plain hello", async () => {
  const sent: unknown[] = [];
  let open: () => void = () => {};
  const client = new DaemonClient({
    url: "ws://test",
    clientId: "test",
    transportFactory: () => ({
      send: (data) => {
        sent.push(data);
      },
      close: () => {},
      onOpen: (handler) => {
        open = handler;
        return () => {};
      },
      onClose: () => () => {},
      onError: () => () => {},
      onMessage: () => () => {},
    }),
    e2ee: { enabled: true, daemonPublicKeyB64: exportPublicKey(generateKeyPair().publicKey) },
    reconnect: { enabled: false },
  });
  const connecting = client.connect().catch(() => {});
  try {
    await vi.waitFor(() => expect(open).not.toBe(undefined));
    await vi.waitFor(
      () => {
        open();
        expect(sent.length).toBeGreaterThan(0);
      },
      { timeout: 15_000 },
    );
    // Selection is by configuration: the first frame is the E2EE hello, not a session hello.
    expect(JSON.parse(sent[0] as string)).toMatchObject({ type: "e2ee_hello" });
  } finally {
    await client.close();
    await connecting;
  }
});

test("findWorkspace works across legacy pre-workspaceMultiplicity daemons", async () => {
  const h = connection({ ownedSubscriptions: false, workspaceMultiplicity: false });
  try {
    const connecting = h.client.connect();
    h.open();
    await connecting;
    const finding = h.client.findWorkspace("/second");
    const firstReq = h.sent.at(-1)!.message!;
    expect(firstReq.type).toBe("fetch_agents_request");
    h.receive({
      type: "fetch_agents_response",
      payload: {
        requestId: firstReq.requestId,
        entries: [legacyAgent({ id: "a1", cwd: "/first" })],
        pageInfo: { hasMore: true, nextCursor: "page-2", prevCursor: null },
      },
    });
    await vi.waitFor(() =>
      expect(h.sent.filter((frame) => frame.message?.type === "fetch_agents_request")).toHaveLength(
        2,
      ),
    );
    const secondReq = h.sent.at(-1)!.message!;
    h.receive({
      type: "fetch_agents_response",
      payload: {
        requestId: secondReq.requestId,
        entries: [legacyAgent({ id: "a2", cwd: "/second" })],
        pageInfo: { hasMore: false, nextCursor: null, prevCursor: "page-2" },
      },
    });
    const found = await finding;
    expect(found).toMatchObject({ id: "/second", workspaceDirectory: "/second" });
  } finally {
    await h.client.close();
  }
});

test("inspectWorkspaceArchive gates on features.workspaceArchiveWarnings", async () => {
  const older = connection({ workspaceArchiveWarnings: false });
  try {
    const connecting = older.client.connect();
    older.open();
    await connecting;
    const sentBefore = older.sent.length;
    await expect(older.client.inspectWorkspaceArchive(["wks_1"])).rejects.toThrow(
      "Update the host to inspect workspace archive warnings",
    );
    expect(older.sent).toHaveLength(sentBefore);
  } finally {
    await older.client.close();
  }

  const capable = connection({ workspaceArchiveWarnings: true });
  try {
    const connecting = capable.client.connect();
    capable.open();
    await connecting;
    const inspecting = capable.client.inspectWorkspaceArchive(["wks_1"]);
    const request = capable.sent.at(-1)!.message!;
    expect(request).toMatchObject({
      type: "workspace.archive.inspect.request",
      workspaceIds: ["wks_1"],
    });
    capable.receive({
      type: "workspace.archive.inspect.response",
      payload: {
        requestId: request.requestId,
        results: [
          {
            workspaceId: "wks_1",
            warnings: [
              {
                code: "agents.running",
                params: { count: 1 },
                message: "1 agent is still running and will be stopped.",
              },
            ],
            error: null,
          },
        ],
        error: null,
      },
    });
    await expect(inspecting).resolves.toEqual({
      requestId: request.requestId,
      results: [
        {
          workspaceId: "wks_1",
          warnings: [
            {
              code: "agents.running",
              params: { count: 1 },
              message: "1 agent is still running and will be stopped.",
            },
          ],
          error: null,
        },
      ],
      error: null,
    });
  } finally {
    await capable.client.close();
  }
});
