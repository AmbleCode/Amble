import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  HostImageValidator,
  InputImageStaging,
} from "../../features/file-previews/image-input/index.js";
import {
  createAmbleRouting,
  type AmbleRouting,
} from "../../features/routing/amble-routing/index.js";
import {
  evaluateMonthlyLimit,
  spendLimitMessage,
} from "../../features/work-tracking/reply-costs/spend-limit.js";
import type { AccountSwitchCoordinator } from "../../features/agent-session/agent-account-switch/coordinator.js";
import { AgentManager, type ActiveManagedAgent } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { ClaudeProviderOptionsSchema } from "./providers/claude/options.js";
import { validateProviderOptions } from "./provider-options.js";
import type {
  AgentClient,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
  AgentPromptInput,
  AgentPersistenceHandle,
} from "./agent-sdk-types.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: true,
  supportsToolInvocations: true,
};

/** p0 and p1 are two keys for one model service; p2 is a different service. */
const SERVICES: Record<string, string> = { p0: "codex", p1: "codex", p2: "claude" };

async function fixture(options: {
  fail: string[];
  failure?: string;
  list?: object;
  /** p0 and p1 share one native login home, so they share a native session. */
  sharedHome?: boolean;
  /**
   * Create the chat the way a client could: ordinary labels, no host enrollment. Used to prove
   * that forged routing labels change nothing.
   */
  forgedLabels?: Record<string, string>;
  /** The chat's permission mode on p0, and the modes each provider offers. */
  currentMode?: string;
  modes?: Record<string, { id: string; colorTier?: string }[]>;
  /** Runs before a connection opens a session; throwing makes that start fail. */
  onOpen?: (provider: string, config: Partial<AgentSessionConfig>) => void;
  providerOptions?: AgentSessionConfig["providerOptions"];
  spendRefusal?: () => Promise<string | null>;
}) {
  const cwd = createTempDirSync("amble-routing-manager-", { cleanup: "manual" });
  const logger = createTestLogger();
  const storage = new AgentStorage(join(cwd, "agents"), logger);
  const starts: string[] = [];
  const creates: { provider: string; config: AgentSessionConfig }[] = [];
  const resumes: string[] = [];
  const failing = new Set(options.fail);
  let failure = options.failure ?? "429 rate limit. Try again in 30 seconds";
  let clock = Date.UTC(2026, 9, 27, 19, 0, 0);

  class Session implements AgentSession {
    readonly capabilities = capabilities;
    readonly listeners = new Set<(event: AgentStreamEvent) => void>();
    readonly id: string;
    turnId?: string;
    constructor(
      readonly provider: string,
      readonly config: AgentSessionConfig,
      id?: string,
    ) {
      this.id = id ?? randomUUID();
    }
    async run(): Promise<never> {
      throw new Error("Use manager");
    }
    async startTurn() {
      starts.push(this.provider);
      const turnId = (this.turnId = randomUUID());
      setTimeout(() => {
        this.emit({ type: "turn_started", provider: this.provider, turnId });
        this.emit(
          failing.has(this.provider)
            ? { type: "turn_failed", provider: this.provider, turnId, error: failure }
            : { type: "turn_completed", provider: this.provider, turnId },
        );
      }, 0);
      return { turnId };
    }
    emit(event: AgentStreamEvent) {
      for (const cb of this.listeners) cb(event);
    }
    subscribe(cb: (event: AgentStreamEvent) => void) {
      this.listeners.add(cb);
      return () => this.listeners.delete(cb);
    }
    async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}
    async getRuntimeInfo() {
      return { provider: this.provider, sessionId: this.id, model: this.config.model };
    }
    async getAvailableModes() {
      return options.modes?.[this.provider] ?? [];
    }
    async getCurrentMode() {
      return this.config.modeId ?? null;
    }
    async setMode(modeId: string) {
      this.config.modeId = modeId;
    }
    getPendingPermissions() {
      return [];
    }
    async respondToPermission() {}
    describePersistence() {
      return { provider: this.provider, sessionId: this.id };
    }
    async interrupt() {}
    async close() {}
  }

  const clients = Object.fromEntries(
    Object.keys(SERVICES).map((provider) => {
      const client: AgentClient = {
        provider,
        capabilities,
        async isAvailable() {
          return true;
        },
        async fetchCatalog() {
          return { models: [], modes: options.modes?.[provider] ?? [] };
        },
        async createSession(config) {
          options.onOpen?.(provider, config);
          creates.push({ provider, config });
          return new Session(provider, config);
        },
        async resumeSession(handle: AgentPersistenceHandle, config) {
          options.onOpen?.(provider, config ?? {});
          resumes.push(provider);
          return new Session(provider, { provider, cwd, ...config }, handle.sessionId);
        },
      };
      return [provider, client];
    }),
  );
  const providerDefinitions = Object.fromEntries(
    Object.entries(SERVICES).map(([provider, source], index) => [
      provider,
      {
        enabled: true,
        label: `Connection ${index}`,
        directKeySource: source,
        ...(options.sharedHome !== false && (provider === "p0" || provider === "p1")
          ? { cliAccountKey: "home-a" }
          : {}),
      },
    ]),
  );

  let routing!: AmbleRouting;
  const manager = new AgentManager({
    clients,
    providerDefinitions,
    registry: storage,
    logger,
    spendRefusal: options.spendRefusal,
    ambleRouting: (routing = createAmbleRouting({
      home: cwd,
      now: () => clock,
      timeZone: "America/Chicago",
      policyOptions: { oneSubscriptionPerVendor: true, requireSeparateAccountAttestation: true },
      catalog: { describe: (id) => manager.describeRoutingConnection(id) },
    })).coordinator,
    imageValidator: new HostImageValidator({ validate: async () => {} }),
    imageInputStaging: new InputImageStaging({
      files: {
        initialize: async () => {},
        createRequest: () => ({ materialize: () => ({ path: "fixture.png" }), dispose() {} }),
        dispose() {},
      },
    }),
  });
  const service = (provider: string) => manager.describeRoutingConnection(provider)?.service ?? "";
  routing.service.handle({
    type: "lyre.routing.list.save.request",
    requestId: "save",
    list: options.list ?? {
      entries: [
        { id: "e1", providerId: "p0", label: "GPT", modelId: "m0" },
        { id: "e2", providerId: "p1", label: "GPT backup", modelId: "m1", separateAccount: true },
        { id: "e3", providerId: "p2", label: "Claude Opus", modelId: "m2" },
      ],
      allowedServices: [service("p2")],
    },
  });
  const agent = await manager.createAgent(
    {
      provider: "p0",
      cwd,
      model: "m0",
      modeId: options.currentMode,
      ...(options.providerOptions ? { providerOptions: options.providerOptions } : {}),
    },
    undefined,
    {
      workspaceId: undefined,
      ...(options.forgedLabels
        ? { labels: options.forgedLabels }
        : { routing: { entryId: "e1", service: service("p0") } }),
    },
  );
  onTestFinished(async () => {
    manager.prepareForShutdown();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    removeTempDirSync(cwd);
  });
  const notices = async () =>
    (await manager.getTimeline(agent.id)).flatMap((item) =>
      item.type === "notification" ? [`${item.level}: ${item.message}`] : [],
    );
  return {
    manager,
    agent,
    routing,
    clients,
    starts,
    creates,
    resumes,
    notices,
    failing,
    advance(ms: number) {
      clock += ms;
    },
    setFailure(message: string) {
      failure = message;
    },
    service,
    labels: () => manager.getAgent(agent.id)?.labels ?? {},
    async send(prompt: AgentPromptInput = "Finish my task") {
      return manager.runAgent(agent.id, prompt, { clientMessageId: randomUUID() });
    },
  };
}

test("a rate limit on one key resumes the native session on the next key of the same service", async () => {
  const f = await fixture({ fail: ["p0"] });
  await f.send();
  expect(f.starts).toEqual(["p0", "p1"]);
  expect(f.resumes).toEqual(["p1"]);
  expect(f.creates.map((create) => create.provider)).toEqual(["p0"]);
  expect(f.labels()["amble.routing.entry"]).toBe("e2");
  expect(await f.notices()).toContainEqual(
    "info: LYRE_ROUTING_SWITCHED: Key 1 (GPT) failed: rate limit, resets 2:00 PM. Switched to Key 2 (GPT backup).",
  );
});

test("a different service is a Fork in the same chat with the interrupted request", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 upstream exploded",
    list: {
      entries: [
        { id: "e1", providerId: "p0", label: "GPT", modelId: "m0" },
        { id: "e3", providerId: "p2", label: "Claude Opus", modelId: "m2" },
      ],
      allowedServices: ["connections:claude"],
    },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.resumes).toEqual([]);
  expect(f.creates.map((create) => create.provider)).toEqual(["p0", "p2"]);
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("<lyre_account_fork_context>");
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("Finish my task");
  expect(f.creates[1].config.model).toBe("m2");
  expect(f.manager.getAgent(f.agent.id)?.id).toBe(f.agent.id);
  expect(f.routing.coordinator.chats.get(f.agent.id)).toEqual({
    currentEntryId: "e3",
    usedServices: new Set([f.service("p0"), f.service("p2")]),
  });
  expect(await f.notices()).toContainEqual(
    "info: LYRE_ROUTING_SWITCHED: Key 1 (GPT) failed: 500 upstream exploded. Switched to Key 2 (Claude Opus). The native session, its cache, provider subagents and in-flight tool state were replaced; older history is still saved in this chat.",
  );
});

test("every entry is attempted once, then the request fails with a persisted warning", async () => {
  const f = await fixture({ fail: ["p0", "p1", "p2"], failure: "500 boom" });
  await expect(f.send()).rejects.toThrow("500 boom");
  expect(f.starts).toEqual(["p0", "p1", "p2"]);
  expect((await f.notices()).at(-1)).toMatch(
    /^warning: LYRE_ROUTING_EXHAUSTED: Key 3 \(Claude Opus\)/,
  );
});

test("the host's own spending cap starts no turn and switches no key", async () => {
  const message = spendLimitMessage(
    evaluateMonthlyLimit({ limitUsd: 1, summary: { costUsd: 2, priced: 1, replies: 1 } }),
  );
  let capped = false;
  // Automatic key switching is the one that would read this wording as a provider usage limit.
  const f = await fixture({
    fail: [],
    spendRefusal: async () => (capped ? message : null),
    forgedLabels: { "amble.keys.autoFailover": "true" },
  });
  await f.send();
  capped = true;
  await expect(f.send()).rejects.toThrow("Monthly API spending limit reached");
  await expect(f.manager.replaceAgentRun(f.agent.id, "Again").then(drain)).rejects.toThrow(
    "Monthly API spending limit reached",
  );
  // A switch would happen in the background, after the refusal.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(f.starts).toEqual(["p0"]);
  expect(f.resumes).toEqual([]);
  expect(f.creates.map((create) => create.provider)).toEqual(["p0"]);
  expect(await f.notices()).toEqual([]);
  // The same words from a provider would switch; the host's own refusal is not an account failure.
  const coordinator = Reflect.get(f.manager, "accountSwitch") as AccountSwitchCoordinator;
  const live = (Reflect.get(f.manager, "agents") as Map<string, ActiveManagedAgent>).get(
    f.agent.id,
  )!;
  expect(coordinator.handlesTurnFailure(live, "Monthly usage limit reached")).toBe(true);
  expect(coordinator.handlesTurnFailure(live, message)).toBe(false);
});

async function drain(events: AsyncGenerator<AgentStreamEvent>): Promise<void> {
  for await (const event of events) void event;
}

test("errors the host or person caused never switch", async () => {
  const f = await fixture({ fail: ["p0"], failure: "REMOTE_MODEL_DENIED" });
  await expect(f.send()).rejects.toThrow("REMOTE_MODEL_DENIED");
  expect(f.starts).toEqual(["p0"]);
  expect((await f.notices()).filter((notice) => notice.includes("Switched"))).toEqual([]);
});

test("a chat uses Amble Routing or Automatic, never both", async () => {
  const f = await fixture({ fail: [] });
  await expect(f.manager.setAutoKeyFailover(f.agent.id, true)).rejects.toThrow(
    /AGENT_KEY_AUTOMATIC_UNAVAILABLE/,
  );
  expect(f.labels()["amble.keys.autoFailover"]).toBe("false");
});

test("the next request returns to the first entry once its limit has reset", async () => {
  const f = await fixture({ fail: ["p0"] });
  await f.send();
  expect(f.labels()["amble.routing.entry"]).toBe("e2");
  f.failing.delete("p0");
  // Still cooling down: the chat stays on the second key.
  await f.send("Second request");
  expect(f.starts.at(-1)).toBe("p1");
  f.advance(31_000);
  await f.send("Third request");
  expect(f.starts.at(-1)).toBe("p0");
  expect(f.labels()["amble.routing.entry"]).toBe("e1");
  expect(await f.notices()).toContainEqual(
    "info: LYRE_ROUTING_RETURNED: Returned to Key 1 (GPT), which can be used again. Left Key 2 (GPT backup).",
  );
});

test("with returnToTopWhenReset off the chat stays on the entry that last worked", async () => {
  const f = await fixture({
    fail: ["p0"],
    list: {
      entries: [
        { id: "e1", providerId: "p0", label: "GPT" },
        { id: "e2", providerId: "p1", label: "GPT backup", separateAccount: true },
      ],
      returnToTopWhenReset: false,
    },
  });
  await f.send();
  f.failing.delete("p0");
  f.advance(31_000);
  await f.send("Next");
  expect(f.starts.at(-1)).toBe("p1");
  expect(f.labels()["amble.routing.entry"]).toBe("e2");
});

test("history is not forked to a service the owner has not allowed", async () => {
  const f = await fixture({
    fail: ["p0"],
    list: {
      entries: [
        { id: "e1", providerId: "p0", label: "GPT" },
        { id: "e3", providerId: "p2", label: "Claude Opus" },
      ],
    },
  });
  await expect(f.send()).rejects.toThrow();
  expect(f.starts).toEqual(["p0"]);
  expect((await f.notices()).at(-1)).toContain("has not allowed that service");
});

test("after a rate limit an unmarked key of the same service is skipped; the next service takes over", async () => {
  const f = await fixture({
    fail: ["p0"],
    // Different native homes: p1 is a different account, so it needs the attestation.
    sharedHome: false,
    list: {
      entries: [
        { id: "e1", providerId: "p0", label: "GPT" },
        { id: "e2", providerId: "p1", label: "GPT backup" },
        { id: "e3", providerId: "p2", label: "Claude Opus" },
      ],
      allowedServices: ["connections:claude"],
    },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.resumes).toEqual([]);
});

test("keys with different native homes cannot share a native session, so the switch is a Fork", async () => {
  const f = await fixture({ fail: ["p0"], sharedHome: false });
  await f.send();
  expect(f.starts).toEqual(["p0", "p1"]);
  expect(f.resumes).toEqual([]);
  expect(f.creates.map((create) => create.provider)).toEqual(["p0", "p1"]);
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("<lyre_account_fork_context>");
});

test("an enrolled chat mirrors its state in display labels, but the host store decides", async () => {
  const f = await fixture({ fail: [] });
  expect(f.labels()["amble.routing.list"]).toBe("default");
  expect(f.labels()["amble.routing.entry"]).toBe("e1");
  expect(f.routing.coordinator.chats.get(f.agent.id)?.currentEntryId).toBe("e1");
});

const forged = {
  "amble.routing.enabled": "true",
  "amble.routing.list": "default",
  "amble.routing.entry": "e1",
  "lyre.routing.services": JSON.stringify(["connections:codex", "connections:claude"]),
};
const openList = {
  entries: [
    { id: "e1", providerId: "p0", label: "GPT" },
    { id: "e3", providerId: "p2", label: "Claude Opus" },
  ],
};

test("forged routing labels at creation neither enroll the chat nor skip the consent rule", async () => {
  const f = await fixture({ fail: ["p0"], forgedLabels: forged, list: openList });
  expect(f.routing.coordinator.chats.has(f.agent.id)).toBe(false);
  expect(f.labels()["amble.routing.enabled"]).toBeUndefined();
  await expect(f.send()).rejects.toThrow();
  expect(f.starts).toEqual(["p0"]);
});

test("a client label write cannot enroll a chat or rewrite a routed chat's disclosed services", async () => {
  const plain = await fixture({ fail: ["p0"], forgedLabels: { surface: "w" }, list: openList });
  await plain.manager.setLabels(plain.agent.id, forged);
  expect(plain.routing.coordinator.chats.has(plain.agent.id)).toBe(false);
  expect(plain.labels()["amble.routing.enabled"]).toBeUndefined();
  await expect(plain.send()).rejects.toThrow();
  expect(plain.starts).toEqual(["p0"]);

  const routed = await fixture({ fail: ["p0"], list: openList });
  await routed.manager.setLabels(routed.agent.id, forged);
  expect(routed.routing.coordinator.chats.get(routed.agent.id)?.usedServices).toEqual(
    new Set([routed.service("p0")]),
  );
  await expect(routed.send()).rejects.toThrow();
  expect(routed.starts).toEqual(["p0"]);
});

test("caller routing labels are dropped at every creation, so MCP and Hub callers cannot forge them", async () => {
  const f = await fixture({ fail: [], forgedLabels: forged });
  const other = await f.manager.createAgent(
    { provider: "p1", cwd: f.agent.cwd, model: "m1" },
    undefined,
    { workspaceId: undefined, labels: forged },
  );
  expect(f.routing.coordinator.chats.has(other.id)).toBe(false);
  expect(f.manager.getAgent(other.id)?.labels["amble.routing.enabled"]).toBeUndefined();
});

test("choosing a model by hand takes the chat out of routing and the choice sticks", async () => {
  const f = await fixture({ fail: ["p0"], list: openList });
  await f.manager.setAgentModel(f.agent.id, "m9");
  expect(f.routing.coordinator.chats.has(f.agent.id)).toBe(false);
  expect(f.labels()["amble.routing.entry"]).toBeUndefined();
  expect(f.labels()["amble.routing.list"]).toBeUndefined();
  await expect(f.send()).rejects.toThrow();
  expect(f.starts).toEqual(["p0"]);
});

test("deleting a chat drops its routing state", async () => {
  const f = await fixture({ fail: [] });
  await f.manager.deleteAgentState(f.agent.id);
  expect(f.routing.coordinator.chats.has(f.agent.id)).toBe(false);
});

const crossService = {
  entries: [
    { id: "e1", providerId: "p0", label: "GPT" },
    { id: "e3", providerId: "p2", label: "Claude Opus" },
  ],
  allowedServices: ["connections:claude"],
};

test("a cross-service fork lands on the closest mode that is at least as restrictive", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: crossService,
    currentMode: "default",
    modes: { p2: [{ id: "full-access" }, { id: "auto" }, { id: "on-request" }] },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.creates[1].config.modeId).toBe("on-request");
});

test("when the next service has no mode as strict, the switch is refused and the chat stays put", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: crossService,
    currentMode: "plan",
    modes: { p2: [{ id: "default" }, { id: "full-access" }] },
  });
  await expect(f.send()).rejects.toThrow("500 boom");
  expect(f.starts).toEqual(["p0"]);
  expect(f.creates).toHaveLength(1);
  expect(f.routing.coordinator.chats.get(f.agent.id)?.currentEntryId).toBe("e1");
  expect((await f.notices()).at(-1)).toMatch(/^warning: LYRE_ROUTING_SWITCH_FAILED/);
});

const modelessEntry = (acceptProviderDefaultMode?: boolean) => ({
  entries: [
    { id: "e1", providerId: "p0", label: "GPT" },
    {
      id: "e3",
      providerId: "p2",
      label: "Claude Opus",
      ...(acceptProviderDefaultMode ? { acceptProviderDefaultMode } : {}),
    },
  ],
  allowedServices: ["connections:claude"],
});

test("a provider that offers no permission modes is refused unless the owner opted in on that entry", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: modelessEntry(),
    currentMode: "default",
    modes: { p2: [] },
  });
  await expect(f.send()).rejects.toThrow("500 boom");
  expect(f.starts).toEqual(["p0"]);
  expect((await f.notices()).at(-1)).toMatch(/^warning: LYRE_ROUTING_SWITCH_FAILED/);
});

test("with the opt-in a mode-less provider takes over and the chat is told it runs on its own approvals", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: modelessEntry(true),
    currentMode: "default",
    modes: { p2: [] },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.creates[1].config.modeId).toBeUndefined();
  expect((await f.notices()).some((notice) => /LYRE_ROUTING_DEFAULT_MODE/.test(notice))).toBe(true);
});

test("the opt-in never loosens approvals on a provider that does list modes", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: modelessEntry(true),
    currentMode: "plan",
    modes: { p2: [{ id: "default" }, { id: "full-access" }] },
  });
  await expect(f.send()).rejects.toThrow("500 boom");
  expect(f.starts).toEqual(["p0"]);
  expect((await f.notices()).at(-1)).toMatch(/^warning: LYRE_ROUTING_SWITCH_FAILED/);
});

test("a switch hands the adapter only a connection id, a model and mode fields, never a credential", async () => {
  const f = await fixture({ fail: ["p0"], failure: "500 boom" });
  const reload = vi.spyOn(f.manager, "reloadAgentSession");
  await f.send();
  expect(reload).toHaveBeenCalledTimes(1);
  const [, overrides, reloadOptions] = reload.mock.calls[0];
  expect(
    Object.keys(overrides ?? {}).every((key) =>
      ["model", "modeId", "thinkingOptionId"].includes(key),
    ),
  ).toBe(true);
  expect(reloadOptions).toMatchObject({
    directKeyProvider: "p1",
    routingSwitch: { mode: "resume" },
  });
  expect(JSON.stringify([overrides, f.manager.getAgent(f.agent.id)?.config])).not.toMatch(
    /api[-_]?key|token|secret|oauth|cookie/i,
  );
});

test("a key sharing the failing key's login home is the same account and needs no attestation", async () => {
  const f = await fixture({
    fail: ["p0"],
    list: {
      entries: [
        { id: "e1", providerId: "p0", label: "GPT" },
        { id: "e2", providerId: "p1", label: "GPT backup" },
      ],
    },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p1"]);
});

const threeServices = {
  entries: [
    { id: "e1", providerId: "p0", label: "GPT", modelId: "m0" },
    { id: "e2", providerId: "p1", label: "GPT backup", modelId: "m1", separateAccount: true },
    { id: "e3", providerId: "p2", label: "Claude Opus", modelId: "m2" },
  ],
  allowedServices: ["connections:claude"],
};

test("a switch to another service leaves the old service's own settings behind", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: { ...threeServices, entries: [threeServices.entries[0], threeServices.entries[2]] },
    providerOptions: { auto_accept: true },
    onOpen: (provider, config) => {
      if (provider === "p2")
        validateProviderOptions("claude", ClaudeProviderOptionsSchema, config.providerOptions);
    },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.creates[1].config.providerOptions?.auto_accept).toBeUndefined();
});

test("a connection that cannot start is passed over for the next one", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: threeServices,
    onOpen: (provider) => {
      if (provider === "p1") throw new Error("could not start");
    },
  });
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.labels()["amble.routing.entry"]).toBe("e3");
  const notices = await f.notices();
  expect(notices).toContainEqual(
    "warning: LYRE_ROUTING_SWITCH_FAILED: Could not switch from Key 1 (GPT) to Key 2 (GPT backup). Trying the next one.",
  );
  expect(notices.at(-1)).toMatch(/^info: LYRE_ROUTING_SWITCHED: .*Switched to Key 3/);
});

test("when no connection can start, each is tried once and the request fails", async () => {
  const opened: string[] = [];
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: threeServices,
    onOpen: (provider) => {
      opened.push(provider);
      if (provider !== "p0") throw new Error("could not start");
    },
  });
  await expect(f.send()).rejects.toThrow("500 boom");
  expect(f.starts).toEqual(["p0"]);
  expect(opened.filter((provider) => provider !== "p0")).toEqual(["p1", "p2"]);
  expect((await f.notices()).at(-1)).toMatch(
    /^warning: LYRE_ROUTING_SWITCH_FAILED: .*Check the routing list, then retry\.$/,
  );
  expect(f.routing.coordinator.chats.get(f.agent.id)?.currentEntryId).toBe("e1");
});

test("a first entry that fails to start is left alone for a while, not retried every request", async () => {
  let broken = false;
  let attempts = 0;
  const f = await fixture({
    fail: ["p0"],
    onOpen: (provider) => {
      if (provider !== "p0" || !broken) return;
      attempts += 1;
      throw new Error("could not start");
    },
  });
  await f.send();
  f.failing.delete("p0");
  broken = true;
  f.advance(31_000);
  await f.send("Second request");
  await f.send("Third request");
  expect(attempts).toBe(1);
  expect(f.starts).toEqual(["p0", "p1", "p1", "p1"]);
  broken = false;
  f.advance(61_000);
  await f.send("Fourth request");
  expect(f.starts.at(-1)).toBe("p0");
});

test("a request the person stopped during a switch does not pause the connection", async () => {
  const f = await fixture({ fail: ["p0"] });
  await f.send();
  f.failing.delete("p0");
  f.advance(31_000);
  let stopped = false;
  const reload = vi.spyOn(f.manager, "reloadAgentSession").mockImplementationOnce(async () => {
    stopped = true;
    throw new Error("AGENT_KEY_CONTINUATION_CANCELED");
  });
  await f.manager
    .runAgent(f.agent.id, "Stopped request", {
      clientMessageId: randomUUID(),
      assertCanRun: () => {
        if (stopped) throw new Error("stopped");
      },
    })
    .catch(() => {});
  reload.mockRestore();
  await f.send("Next request");
  expect(f.starts.at(-1)).toBe("p0");
});

test("a connection with fixed permission modes is not asked for its catalog during a switch", async () => {
  const f = await fixture({
    fail: ["p0"],
    failure: "500 boom",
    list: { ...threeServices, entries: [threeServices.entries[0], threeServices.entries[2]] },
    currentMode: "default",
    modes: { p0: [{ id: "default" }], p2: [{ id: "default" }, { id: "plan" }] },
  });
  const client = f.clients.p2;
  client.fixedModes = [{ id: "default", label: "Ask" }];
  const fetchCatalog = vi.spyOn(client, "fetchCatalog");
  await f.send();
  expect(f.starts).toEqual(["p0", "p2"]);
  expect(f.creates[1].config.modeId).toBe("default");
  expect(fetchCatalog).not.toHaveBeenCalled();
});
