import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  createAmbleRouting,
  type AmbleRouting,
} from "../../features/routing/amble-routing/index.js";
import { AgentManager } from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import type {
  AgentClient,
  AgentPersistenceHandle,
  AgentPromptInput,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "./agent-sdk-types.js";

const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: true,
  supportsToolInvocations: true,
};

/**
 * p0 and p2 are different model services. p3 is disabled and p4 is not installed. None of them
 * share a switching source, so the saved-key switch would refuse every move between them.
 */
const PROVIDERS: Record<
  string,
  { label: string; source: string; enabled: boolean; available: boolean; failsToStart?: boolean }
> = {
  p0: { label: "Codex one", source: "codex", enabled: true, available: true },
  p2: { label: "Claude two", source: "claude", enabled: true, available: true },
  p3: { label: "Disabled three", source: "gemini", enabled: false, available: true },
  p4: { label: "Offline four", source: "opencode", enabled: true, available: false },
  p5: { label: "Broken five", source: "pi", enabled: true, available: true, failsToStart: true },
};

async function fixture(
  options: {
    currentMode?: string;
    modes?: Record<string, { id: string; colorTier?: string }[]>;
    routed?: boolean;
    instructionDelivery?: Record<string, { status: string }>;
  } = {},
) {
  const cwd = mkdtempSync(join(tmpdir(), "amble-provider-continuation-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(cwd, "agents"), logger);
  const creates: { provider: string; config: AgentSessionConfig }[] = [];
  const closes: string[] = [];
  const sessions: Session[] = [];
  let hold = false;
  let holdPermission = false;
  /** What the next turns end with instead of finishing; null once usage is available. */
  let limit: string | null = null;
  const prompts: { provider: string; prompt: AgentPromptInput }[] = [];

  class Session implements AgentSession {
    readonly capabilities = capabilities;
    readonly listeners = new Set<(event: AgentStreamEvent) => void>();
    readonly id = randomUUID();
    turnId?: string;
    constructor(
      readonly provider: string,
      readonly config: AgentSessionConfig,
    ) {
      sessions.push(this);
    }
    async run(): Promise<never> {
      throw new Error("Use manager");
    }
    async startTurn(prompt: AgentPromptInput) {
      prompts.push({ provider: this.provider, prompt });
      const turnId = (this.turnId = randomUUID());
      setTimeout(() => {
        this.emit({ type: "turn_started", provider: this.provider, turnId });
        if (hold) {
          if (holdPermission)
            this.emit({
              type: "permission_requested",
              provider: this.provider,
              request: { id: "perm-1", provider: this.provider, kind: "tool", name: "Read file" },
              turnId,
            });
          return;
        }
        if (limit) {
          this.emit({
            type: "timeline",
            provider: this.provider,
            turnId,
            item: { type: "assistant_message", text: "Working on it." },
          });
          const error = limit;
          limit = null;
          this.emit({ type: "turn_failed", provider: this.provider, turnId, error });
          return;
        }
        this.emit({
          type: "timeline",
          provider: this.provider,
          turnId,
          item: { type: "assistant_message", text: "Done with the first request." },
        });
        this.emit({ type: "turn_completed", provider: this.provider, turnId });
      }, 0);
      return { turnId };
    }
    finishHeldTurn() {
      if (!this.turnId) throw new Error("No turn to finish");
      if (holdPermission)
        this.emit({
          type: "permission_resolved",
          provider: this.provider,
          requestId: "perm-1",
          resolution: { behavior: "allow" },
          turnId: this.turnId,
        });
      this.emit({ type: "turn_completed", provider: this.provider, turnId: this.turnId });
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
      return {
        provider: this.provider,
        sessionId: this.id,
        model: this.config.model ?? null,
        extra: options.instructionDelivery?.[this.provider]
          ? { "lyre.instructionDelivery": options.instructionDelivery[this.provider] }
          : {},
      };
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
    describePersistence(): AgentPersistenceHandle {
      return { provider: this.provider, sessionId: this.id };
    }
    async interrupt() {}
    async close() {
      closes.push(this.id);
    }
  }

  const clients = Object.fromEntries(
    Object.entries(PROVIDERS).map(([provider, definition]) => {
      const client: AgentClient = {
        provider,
        capabilities,
        async isAvailable() {
          return definition.available;
        },
        async fetchCatalog() {
          return { models: [], modes: options.modes?.[provider] ?? [] };
        },
        async createSession(config) {
          creates.push({ provider, config });
          if (definition.failsToStart) throw new Error("native session refused to start");
          return new Session(provider, config);
        },
        async resumeSession(handle: AgentPersistenceHandle, config) {
          return new Session(provider, { provider, cwd, ...config });
        },
      };
      return [provider, client];
    }),
  );
  const providerDefinitions = Object.fromEntries(
    Object.entries(PROVIDERS).map(([provider, definition]) => [
      provider,
      {
        enabled: definition.enabled,
        label: definition.label,
        directKeySource: definition.source,
      },
    ]),
  );
  let routing: AmbleRouting | undefined;
  const manager: AgentManager = new AgentManager({
    clients,
    providerDefinitions,
    registry: storage,
    logger,
    ...(options.routed
      ? {
          ambleRouting: (routing = createAmbleRouting({
            home: cwd,
            now: () => Date.UTC(2026, 10, 6, 12, 0, 0),
            timeZone: "America/Chicago",
            policyOptions: {
              oneSubscriptionPerVendor: true,
              requireSeparateAccountAttestation: true,
            },
            catalog: { describe: (id) => manager.describeRoutingConnection(id) },
          })).coordinator,
        }
      : {}),
  });
  if (routing) {
    routing.service.handle({
      type: "lyre.routing.list.save.request",
      requestId: "save",
      list: {
        entries: [
          { id: "e1", providerId: "p0", label: "Codex one", modelId: "m0" },
          { id: "e2", providerId: "p2", label: "Claude two", modelId: "m2" },
        ],
        allowedServices: [manager.describeRoutingConnection("p2")?.service ?? ""],
      },
    });
  }
  const agent = await manager.createAgent(
    {
      provider: "p0",
      cwd,
      model: "m0",
      modeId: options.currentMode,
      title: "Release notes",
    },
    undefined,
    {
      workspaceId: undefined,
      labels: { topic: "release" },
      ...(routing
        ? {
            routing: {
              entryId: "e1",
              service: manager.describeRoutingConnection("p0")?.service ?? "",
            },
          }
        : {}),
    },
  );
  onTestFinished(async () => {
    manager.prepareForShutdown();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    rmSync(cwd, { recursive: true, force: true });
  });
  const notices = async () =>
    (await manager.getTimeline(agent.id)).flatMap((item) =>
      item.type === "notification" ? [item.message] : [],
    );
  return {
    manager,
    storage,
    agent,
    routing,
    creates,
    closes,
    sessions,
    notices,
    prompts,
    /** The next turn fails like a spent usage window. */
    hitLimit() {
      limit = "You've hit your session limit.";
    },
    async sendIntoLimit(prompt = "First request") {
      limit = "You've hit your session limit.";
      await expect(
        manager.runAgent(agent.id, prompt, { clientMessageId: randomUUID() }),
      ).rejects.toThrow("session limit");
    },
    live: () => manager.getAgent(agent.id),
    latest: () => sessions.at(-1),
    holdTurns(permission = false) {
      hold = true;
      holdPermission = permission;
    },
    async send(prompt = "First request") {
      return manager.runAgent(agent.id, prompt, { clientMessageId: randomUUID() });
    },
  };
}

test("an idle chat continues on another service with the same identity and history", async () => {
  const f = await fixture();
  await f.send("First request");
  const before = await f.manager.getTimeline(f.agent.id);
  const oldSession = f.latest();

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" });

  const after = f.live();
  expect(after?.id).toBe(f.agent.id);
  expect(after?.provider).toBe("p2");
  expect(after?.config.provider).toBe("p2");
  expect(after?.config.model).toBe("m2");
  expect(after?.config.title).toBe("Release notes");
  expect(after?.labels).toMatchObject({ topic: "release" });
  expect((await f.manager.getTimeline(f.agent.id)).slice(0, before.length)).toEqual(before);
  expect(await f.manager.getTimeline(f.agent.id)).toContainEqual(
    expect.objectContaining({ type: "user_message", text: "First request" }),
  );
  expect((await f.notices()).at(-1)).toBe("Continued on “Claude two”.");
  // The old native session is closed; the new one is a fresh session on the other provider.
  expect(oldSession && f.closes).toContain(oldSession.id);
  expect(f.creates.map((create) => create.provider)).toEqual(["p0", "p2"]);
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("<lyre_account_fork_context>");
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("First request");
});

test.each([
  { status: "unsupported", warning: true },
  { status: "configured", warning: false },
  { status: undefined, warning: false },
])(
  "provider continuation with a $status delivery report warns: $warning",
  async ({ status, warning }) => {
    const f = await fixture({
      instructionDelivery: {
        // The old session's report must not decide whether the new session warns.
        p0: { status: status === "unsupported" ? "configured" : "unsupported" },
        ...(status ? { p2: { status } } : {}),
      },
    });
    await f.send("Keep this earlier request saved.");
    const before = await f.manager.getTimeline(f.agent.id);

    await f.manager.continueOnProvider(f.agent.id, { provider: "p2" });

    const timeline = await f.manager.getTimeline(f.agent.id);
    expect(timeline.slice(0, before.length)).toEqual(before);
    const notifications = timeline
      .slice(before.length)
      .filter((item) => item.type === "notification");
    expect(notifications).toEqual([
      expect.objectContaining({
        level: "info",
        message: "Continued on “Claude two”.",
      }),
      ...(warning
        ? [
            expect.objectContaining({
              level: "warning",
              message:
                "“Claude two” can't receive this chat's earlier messages, so it starts without them. The full history stays saved in this chat.",
            }),
          ]
        : []),
    ]);
    // Switching prepares history but sends no request to the target.
    expect(f.latest()?.turnId).toBeUndefined();
  },
);

test("without a model the target provider chooses its default", async () => {
  const f = await fixture();
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" });
  expect(f.creates[1].config.model).toBeUndefined();
  expect(f.live()?.provider).toBe("p2");
});

test("the chat keeps working on the new provider", async () => {
  const f = await fixture();
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" });
  await f.send("Second request");
  expect(f.latest()?.provider).toBe("p2");
  expect(await f.manager.getTimeline(f.agent.id)).toContainEqual(
    expect.objectContaining({ type: "user_message", text: "Second request" }),
  );
});

test("a running turn refuses the move and leaves the chat untouched", async () => {
  const f = await fixture();
  f.holdTurns();
  const stream = f.manager.streamAgent(f.agent.id, "Long task");
  await stream.next();
  const session = f.latest();

  await expect(f.manager.continueOnProvider(f.agent.id, { provider: "p2" })).rejects.toThrow(
    /^AGENT_PROVIDER_CONTINUATION_BUSY: Wait for the current reply/,
  );

  expect(f.live()?.provider).toBe("p0");
  expect(f.creates).toHaveLength(1);
  expect(f.closes).toEqual([]);
  expect(await f.notices()).toEqual([]);
  session?.finishHeldTurn();
  while (!(await stream.next()).done) {
    // drain
  }
});

test("a pending permission refuses the move and leaves the chat untouched", async () => {
  const f = await fixture();
  f.holdTurns(true);
  const stream = f.manager.streamAgent(f.agent.id, "Needs approval");
  await stream.next(); // turn_started
  await stream.next(); // permission_requested
  expect(f.live()?.pendingPermissions.size).toBe(1);
  const session = f.latest();

  await expect(f.manager.continueOnProvider(f.agent.id, { provider: "p2" })).rejects.toThrow(
    /^AGENT_PROVIDER_CONTINUATION_BUSY/,
  );

  expect(f.live()?.provider).toBe("p0");
  expect(f.live()?.pendingPermissions.size).toBe(1);
  expect(f.creates).toHaveLength(1);
  session?.finishHeldTurn();
  while (!(await stream.next()).done) {
    // drain
  }
});

test("the provider the chat is already on is refused, not silently accepted", async () => {
  const f = await fixture();
  await expect(f.manager.continueOnProvider(f.agent.id, { provider: "p0" })).rejects.toThrow(
    /^AGENT_PROVIDER_CONTINUATION_SAME_PROVIDER: This conversation is already on “Codex one”/,
  );
  expect(f.creates).toHaveLength(1);
  expect(f.closes).toEqual([]);
  expect(await f.notices()).toEqual([]);
});

test.each([
  ["a disabled provider", "p3"],
  ["a provider that is not installed", "p4"],
  ["an unknown provider", "nope"],
])("%s is refused before the current session is closed", async (_label, provider) => {
  const f = await fixture();
  await expect(f.manager.continueOnProvider(f.agent.id, { provider })).rejects.toThrow(
    /^AGENT_PROVIDER_CONTINUATION_PROVIDER_UNAVAILABLE/,
  );
  expect(f.live()?.provider).toBe("p0");
  expect(f.creates).toHaveLength(1);
  expect(f.closes).toEqual([]);
  expect(await f.notices()).toEqual([]);
});

test("a target that fails to start leaves the saved chat on its old provider", async () => {
  const f = await fixture();
  await f.send("First request");
  await expect(f.manager.continueOnProvider(f.agent.id, { provider: "p5" })).rejects.toThrow(
    "native session refused to start",
  );
  // The runtime is released like any failed reload; the saved record still names the old provider
  // and its native session, so the next message reopens the chat where it was.
  expect(await f.storage.get(f.agent.id)).toMatchObject({
    id: f.agent.id,
    provider: "p0",
    title: "Release notes",
    persistence: expect.objectContaining({ provider: "p0" }),
  });
});

test("the permission mode moves to the target's equivalent, never a looser one", async () => {
  const f = await fixture({
    currentMode: "default",
    modes: { p0: [{ id: "default" }], p2: [{ id: "bypassPermissions" }, { id: "ask" }] },
  });
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" });
  expect(f.creates[1].config.modeId).toBe("ask");
});

test("a target with no mode as strict as the chat's is refused before anything closes", async () => {
  const f = await fixture({
    currentMode: "default",
    modes: { p0: [{ id: "default" }], p2: [{ id: "bypassPermissions" }] },
  });
  await expect(f.manager.continueOnProvider(f.agent.id, { provider: "p2" })).rejects.toThrow(
    /^AGENT_PROVIDER_CONTINUATION_MODE_UNMAPPED/,
  );
  expect(f.live()?.provider).toBe("p0");
  expect(f.creates).toHaveLength(1);
  expect(f.closes).toEqual([]);
});

test("a chat that used Amble Routing leaves it when the person picks a provider", async () => {
  const f = await fixture({ routed: true });
  expect(f.routing?.coordinator.chats.has(f.agent.id)).toBe(true);
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" });
  expect(f.routing?.coordinator.chats.has(f.agent.id)).toBe(false);
  expect(
    Object.keys(f.live()?.labels ?? {}).filter((key) => key.startsWith("lyre.routing.")),
  ).toEqual([]);
  expect(f.live()?.provider).toBe("p2");
});

test("a refused move does not take a routed chat out of Amble Routing", async () => {
  const f = await fixture({ routed: true });
  await expect(f.manager.continueOnProvider(f.agent.id, { provider: "p0" })).rejects.toThrow(
    /SAME_PROVIDER/,
  );
  expect(f.routing?.coordinator.chats.has(f.agent.id)).toBe(true);
});

test("assessing a move changes nothing and uses the move's own refusals", async () => {
  const f = await fixture();
  await f.send("First request");
  const before = await f.manager.getTimeline(f.agent.id);

  expect(await f.manager.assessProviderContinuation(f.agent.id, "p2")).toEqual({ eligible: true });
  expect(await f.manager.assessProviderContinuation(f.agent.id, "p0")).toMatchObject({
    eligible: false,
    code: "AGENT_PROVIDER_CONTINUATION_SAME_PROVIDER",
  });
  expect(await f.manager.assessProviderContinuation(f.agent.id, "p3")).toMatchObject({
    eligible: false,
    code: "AGENT_PROVIDER_CONTINUATION_PROVIDER_UNAVAILABLE",
  });
  expect(await f.manager.assessProviderContinuation(f.agent.id, "p4")).toMatchObject({
    eligible: false,
    code: "AGENT_PROVIDER_CONTINUATION_PROVIDER_UNAVAILABLE",
  });

  expect(f.live()?.provider).toBe("p0");
  expect(f.creates).toHaveLength(1);
  expect(f.closes).toEqual([]);
  expect(await f.manager.getTimeline(f.agent.id)).toEqual(before);
});

test("assessment reports a strict-mode gap and a running reply, and lets a self-move wait", async () => {
  const strict = await fixture({
    currentMode: "default",
    modes: { p0: [{ id: "default" }], p2: [{ id: "bypassPermissions" }] },
  });
  expect(await strict.manager.assessProviderContinuation(strict.agent.id, "p2")).toMatchObject({
    eligible: false,
    code: "AGENT_PROVIDER_CONTINUATION_MODE_UNMAPPED",
  });

  const f = await fixture();
  f.holdTurns();
  const stream = f.manager.streamAgent(f.agent.id, "Long task");
  await stream.next();
  const session = f.latest();
  expect(await f.manager.assessProviderContinuation(f.agent.id, "p2")).toMatchObject({
    eligible: false,
    code: "AGENT_PROVIDER_CONTINUATION_BUSY",
  });
  expect(
    await f.manager.assessProviderContinuation(f.agent.id, "p2", { waitForTurn: true }),
  ).toEqual({ eligible: true });
  session?.finishHeldTurn();
  while (!(await stream.next()).done) {
    // drain
  }
});

test("a move keeps the chat's Automatic switching opt-in untouched", async () => {
  const f = await fixture();
  await f.manager.updateAgentMetadata(f.agent.id, {
    labels: { "lyre.keys.autoFailover": "true" },
  });
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" });
  expect(f.live()?.labels).toMatchObject({
    topic: "release",
    "lyre.keys.autoFailover": "true",
  });
});

test("a chat on a provider can move onto Amble Routing and becomes a routed chat", async () => {
  const f = await fixture({ routed: true });
  // The person picked a provider by hand, so the chat is no longer routed.
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" });
  expect(f.routing?.coordinator.chats.has(f.agent.id)).toBe(false);

  const start = f.manager.resolveRoutingStart("priority");
  expect(start?.providerId).toBe("p0");
  await f.manager.continueOnRouting(f.agent.id, start!);

  expect(f.live()?.provider).toBe("p0");
  expect(f.routing?.coordinator.chats.has(f.agent.id)).toBe(true);
  expect(f.live()?.labels).toMatchObject({
    "lyre.routing.enabled": "true",
    "lyre.keys.autoFailover": "false",
  });
  expect((await f.notices()).at(-1)).toBe("Continued on Amble Routing, starting with “Codex one”.");
  expect(f.live()?.labels.topic).toBe("release");
});

test("a chat already on Amble Routing is not moved onto it again", async () => {
  const f = await fixture({ routed: true });
  const start = f.manager.resolveRoutingStart("priority");
  await expect(f.manager.continueOnRouting(f.agent.id, start!)).rejects.toThrow(/SAME_PROVIDER/);
  expect(f.creates).toHaveLength(1);
});

const PICKED = { resumeCutOffTurn: true };

test("a chat cut off by a limit carries on by itself on the connection picked for it", async () => {
  const f = await fixture();
  await f.sendIntoLimit("Write the release notes.");

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" }, PICKED);

  await expect.poll(() => f.live()?.lifecycle).toBe("idle");
  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0", "p2"]);
  expect(f.prompts[1].prompt).toContain("Continue the interrupted request");
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("Write the release notes.");
  expect(await f.notices()).toContain("Continued on “Claude two”. Picking up the interrupted work.");
  // The person typed one message; neither the continuation nor the history became another.
  expect(
    (await f.manager.getTimeline(f.agent.id)).filter((item) => item.type === "user_message"),
  ).toEqual([expect.objectContaining({ text: "Write the release notes." })]);
});

test("a finished chat moves without starting a turn, and the next message arrives alone", async () => {
  const f = await fixture();
  await f.send("First request");

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" }, PICKED);
  await f.manager.waitForAgentRunStart(f.agent.id).catch(() => {});

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0"]);
  expect((await f.notices()).at(-1)).toBe("Continued on “Claude two”.");

  await f.send("A new message for the new account");
  // The history travels in the session instructions, never around the new message.
  expect(f.prompts.at(-1)?.prompt).toBe("A new message for the new account");
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("First request");
});

test("a switch nobody asked to resume leaves a cut off chat waiting", async () => {
  const f = await fixture();
  await f.sendIntoLimit();

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" });

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0"]);
});

test("a chat that cannot be given its history does not carry on without it", async () => {
  const f = await fixture({ instructionDelivery: { p2: { status: "unsupported" } } });
  await f.sendIntoLimit();

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" }, PICKED);

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0"]);
});

test.each([
  {
    surface: "saved connection switch",
    move: (f: Awaited<ReturnType<typeof fixture>>) =>
      f.manager.chooseAgentModel(f.agent.id, "m-other"),
    provider: "p0",
  },
  {
    surface: "Amble Routing",
    move: (f: Awaited<ReturnType<typeof fixture>>) => {
      const start = f.manager.resolveRoutingStart();
      if (!start) throw new Error("No routing entry can run");
      return f.manager.continueOnRouting(f.agent.id, start, PICKED);
    },
    provider: "p0",
  },
])("a cut off chat carries on after a change through $surface", async ({ surface, move }) => {
  const f = await fixture({ routed: surface === "Amble Routing" });
  if (surface === "Amble Routing") await f.manager.leaveRouting(f.agent.id);
  await f.sendIntoLimit();

  await move(f);

  await expect.poll(() => f.prompts.length).toBe(2);
  await expect.poll(() => f.live()?.lifecycle).toBe("idle");
  expect(f.prompts[1].prompt).toContain("Continue the interrupted request");
});

test("choosing a model on a finished chat starts nothing", async () => {
  const f = await fixture();
  await f.send();

  await f.manager.chooseAgentModel(f.agent.id, "m-other");

  expect(f.prompts).toHaveLength(1);
});
