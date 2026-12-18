import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../test-utils/test-logger.js";
import {
  createAmbleRouting,
  type AmbleRouting,
} from "../../features/routing/amble-routing/index.js";
import { RoutingChatStore } from "../../features/routing/amble-routing/chat-store.js";
import { AgentManager } from "./agent-manager.js";
import { createAgentCommand } from "./create-agent/create.js";
import { AgentStorage } from "./agent-storage.js";
import type {
  AgentClient,
  AgentPersistenceHandle,
  AgentPromptInput,
  AgentRunOptions,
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
  p1: { label: "Codex alternate", source: "codex", enabled: true, available: true },
  p2: { label: "Claude two", source: "claude", enabled: true, available: true },
  p3: { label: "Disabled three", source: "gemini", enabled: false, available: true },
  p4: { label: "Offline four", source: "opencode", enabled: true, available: false },
  p5: { label: "Broken five", source: "pi", enabled: true, available: true, failsToStart: true },
};

async function fixture(
  options: {
    currentMode?: string;
    modes?: Record<string, { id: string; colorTier?: string; description?: string }[]>;
    routed?: boolean;
    startSavedMode?: string;
    nextEntry?: { provider: string; savedMode?: string };
    shared?: boolean;
    guest?: boolean;
    modeCeiling?: number;
    unavailableCatalog?: string;
    failover?: boolean;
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
  let sourceModesUnavailable = false;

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
        if (options.failover && this.provider === "p0") {
          this.emit({
            type: "turn_failed",
            provider: this.provider,
            turnId,
            error: "Rate limit exceeded",
          });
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
      if (this.provider === "p0" && sourceModesUnavailable) throw new Error("Source signed out");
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
          if (options.unavailableCatalog === provider) throw new Error("unreadable catalog");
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
        ...(provider === "p0" || provider === "p1" ? { cliAccountKey: "test-home" } : {}),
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
  if (options.shared) manager.setWorkspaceShareAuthority({ isShared: () => true });
  if (routing) {
    routing.service.handle({
      type: "lyre.routing.list.save.request",
      requestId: "save",
      list: {
        ...(options.failover ? { returnToTopWhenReset: false } : {}),
        entries: [
          ...(options.nextEntry
            ? [
                {
                  id: "next",
                  providerId: options.nextEntry.provider,
                  modelId: "new-model",
                  defaultModeId: options.nextEntry.savedMode,
                },
              ]
            : []),
          {
            id: "e1",
            providerId: "p0",
            label: "Codex one",
            modelId: "m0",
            defaultModeId: options.startSavedMode,
          },
          ...(options.nextEntry?.provider === "p2"
            ? []
            : [{ id: "e2", providerId: "p2", label: "Claude two", modelId: "m2" }]),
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
      ...(options.guest ? { owner: { kind: "device" as const, principalId: "guest" } } : {}),
      ...(routing
        ? {
            routing: {
              entryId: "e1",
              ...(options.modeCeiling !== undefined ? { modeCeiling: options.modeCeiling } : {}),
              service: manager.describeRoutingConnection("p0")?.service ?? "",
            },
          }
        : {}),
    },
  );
  onTestFinished(async () => {
    manager.prepareForShutdown();
    for (const active of manager.listAgents()) await manager.closeAgent(active.id);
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
    loseSourceModes() {
      sourceModesUnavailable = true;
    },
    holdTurns(permission = false) {
      hold = true;
      holdPermission = permission;
    },
    async send(prompt = "First request", runOptions?: AgentRunOptions) {
      return manager.runAgent(agent.id, prompt, {
        clientMessageId: randomUUID(),
        ...runOptions,
      });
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

test("a custom OpenCode mode with display metadata cannot map to the saved Codex catalog", async () => {
  const f = await fixture({
    currentMode: "main-coding",
    modes: {
      p0: [
        { id: "main-coding", description: "Full-access primary coding agent", colorTier: "#ff0000" },
      ],
      p2: [{ id: "auto" }, { id: "auto-review" }, { id: "full-access" }],
    },
  });
  expect(await f.manager.assessProviderContinuation(f.agent.id, "p2")).toMatchObject({
    eligible: false,
    code: "AGENT_PROVIDER_CONTINUATION_MODE_UNMAPPED",
    reason: expect.stringMatching(/could not verify.*main-coding/),
  });
  await expect(
    f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "gpt-6.2-sol" }),
  ).rejects.toThrow(/^AGENT_PROVIDER_CONTINUATION_MODE_UNMAPPED:.*could not verify.*main-coding/);
  expect(f.live()?.config.modeId).toBe("main-coding");
  expect(f.live()?.provider).toBe("p0");
  expect(f.creates).toHaveLength(1);
  expect(f.closes).toEqual([]);
  expect(await f.notices()).toEqual([]);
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

test("an explicit fork can use the destination default without mapping the source mode", async () => {
  const f = await fixture({
    currentMode: "main-coding",
    modes: { p0: [{ id: "main-coding" }], p2: [{ id: "auto" }, { id: "full-access" }] },
  });
  await f.send("Keep the conversation history");
  const options = { useDestinationMode: () => true };

  expect(await f.manager.assessProviderContinuation(f.agent.id, "p2", options)).toEqual({
    eligible: true,
  });
  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "gpt-6.2-sol" }, options);

  expect(f.live()?.provider).toBe("p2");
  expect(f.creates[1].config.model).toBe("gpt-6.2-sol");
  expect(f.creates[1].config.modeId).toBeUndefined();
  expect(f.creates[1].config.accountForkContext).toContain("Keep the conversation history");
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

const PICKED = { resumeCutOffTurn: {} };

test("a chat cut off by a limit carries on by itself on the connection picked for it", async () => {
  const f = await fixture();
  await f.sendIntoLimit("Write the release notes.");

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2", model: "m2" }, PICKED);

  await expect.poll(() => f.live()?.lifecycle).toBe("idle");
  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0", "p2"]);
  expect(f.prompts[1].prompt).toContain("Continue the interrupted request");
  expect(f.creates[1].config.daemonAppendSystemPrompt).toContain("Write the release notes.");
  expect(await f.notices()).toContain(
    "Continued on “Claude two”. Picking up the interrupted work.",
  );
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
      f.manager.chooseAgentModel(f.agent.id, "m-other", PICKED),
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

  await f.manager.chooseAgentModel(f.agent.id, "m-other", PICKED);

  expect(f.prompts).toHaveLength(1);
});

const ownerRoutingAdmission = { routingEntryBlocked: false };
const routingModes = [{ id: "default" }, { id: "plan" }, { id: "bypassPermissions" }];

test.each(["p1", "p2"])(
  "an owner turn moves onto %s with its saved model and mode",
  async (provider) => {
    const f = await fixture({
      routed: true,
      currentMode: "default",
      modes: { p0: routingModes, [provider]: routingModes },
      nextEntry: { provider, savedMode: "bypassPermissions" },
    });
    await f.send("Move to the preferred entry", ownerRoutingAdmission);
    expect(f.live()?.config).toMatchObject({
      provider,
      model: "new-model",
      modeId: "bypassPermissions",
    });
    expect(f.creates).toHaveLength(provider === "p1" ? 1 : 2);
  },
);

test.each([
  { name: "planning", currentMode: "plan", expected: "plan", savedMode: "bypassPermissions" },
  { name: "read-only", currentMode: "read-only", expected: "plan", savedMode: "bypassPermissions" },
  { name: "removed mode", currentMode: "default", expected: "default", savedMode: "removed" },
  { name: "no saved mode", currentMode: "default", expected: "default", savedMode: undefined },
  {
    name: "non-owner connection",
    currentMode: "default",
    expected: "default",
    savedMode: "bypassPermissions",
    nonOwner: true,
  },
  {
    name: "shared chat",
    currentMode: "default",
    expected: "default",
    savedMode: "bypassPermissions",
    shared: true,
  },
])(
  "a routing fork preserves the safe mapping for $name",
  async ({ currentMode, expected, savedMode, nonOwner, shared }) => {
    const f = await fixture({
      routed: true,
      currentMode,
      modes: { p0: [...routingModes, { id: "read-only" }], p2: routingModes },
      nextEntry: { provider: "p2", savedMode },
      shared,
    });
    await f.send(
      "Move to the preferred entry",
      nonOwner ? { routingEntryBlocked: true } : ownerRoutingAdmission,
    );
    expect(f.live()?.config).toMatchObject({ provider: "p2", modeId: expected });
  },
);

test("an unreadable routing catalogue never launches a fork in the provider default", async () => {
  const f = await fixture({
    routed: true,
    currentMode: "default",
    modes: { p0: routingModes },
    nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
    unavailableCatalog: "p2",
  });
  await f.send("Keep the current connection", ownerRoutingAdmission);
  expect(f.creates).toHaveLength(1);
  expect(f.live()?.provider).toBe("p0");
});

test("an owner continuing on the same connection applies both saved entry settings", async () => {
  const f = await fixture({ currentMode: "default", modes: { p0: routingModes } });
  await f.manager.continueOnRouting(
    f.agent.id,
    {
      providerId: "p0",
      modelId: "new-model",
      modeId: "bypassPermissions",
      strategy: "priority",
      enrollment: { entryId: "e1", service: "codex", strategy: "priority" },
    },
    ownerRoutingAdmission,
  );
  expect(f.live()?.config).toMatchObject({
    provider: "p0",
    model: "new-model",
    modeId: "bypassPermissions",
  });
});

test("an owner continuing across services can apply the saved entry mode", async () => {
  const f = await fixture({
    currentMode: "default",
    modes: { p0: routingModes, p2: [{ id: "bypassPermissions" }] },
  });
  await f.manager.continueOnRouting(
    f.agent.id,
    {
      providerId: "p2",
      modelId: "new-model",
      modeId: "bypassPermissions",
      strategy: "priority",
      enrollment: { entryId: "e2", service: "claude", strategy: "priority" },
    },
    ownerRoutingAdmission,
  );
  expect(f.live()?.config).toMatchObject({
    provider: "p2",
    model: "new-model",
    modeId: "bypassPermissions",
  });
});

test("staying on a routing entry preserves a manual mode change", async () => {
  const f = await fixture({
    routed: true,
    currentMode: "default",
    modes: { p0: routingModes },
    startSavedMode: "bypassPermissions",
  });
  await f.manager.setAgentMode(f.agent.id, "plan", { kind: "owner-connection" });
  await f.send("Stay on this entry", ownerRoutingAdmission);
  expect(f.live()?.currentModeId).toBe("plan");
  expect(f.creates).toHaveLength(1);
});

test("an owner turn that hits a rate limit adopts the failover entry's saved settings", async () => {
  const f = await fixture({
    routed: true,
    failover: true,
    currentMode: "default",
    modes: { p0: routingModes, p2: routingModes },
    nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
  });
  await f.send("Fail over during this owner turn", ownerRoutingAdmission);
  expect(f.live()?.config).toMatchObject({
    provider: "p2",
    model: "new-model",
    modeId: "bypassPermissions",
  });
});

test("a same-service resume maps a planning mode that the target no longer offers", async () => {
  const f = await fixture({
    routed: true,
    currentMode: "plan",
    modes: { p0: routingModes, p1: [{ id: "read-only" }, { id: "bypassPermissions" }] },
    nextEntry: { provider: "p1", savedMode: "bypassPermissions" },
  });
  await f.send("Resume in a restricted mode", ownerRoutingAdmission);
  expect(f.live()?.config).toMatchObject({ provider: "p1", modeId: "read-only" });
});

test("continuing on the current connection keeps the baseline for a non-owner connection", async () => {
  const f = await fixture({ currentMode: "default", modes: { p0: routingModes } });
  await f.manager.continueOnRouting(
    f.agent.id,
    {
      providerId: "p0",
      modelId: "new-model",
      modeId: "bypassPermissions",
      strategy: "priority",
      enrollment: { entryId: "e1", service: "codex", strategy: "priority" },
    },
    { routingEntryBlocked: true },
  );
  expect(f.live()?.config).toMatchObject({ provider: "p0", model: "m0", modeId: "default" });
});

test.each([
  { sourceMode: "main-coding", expected: "bypassPermissions" },
  { sourceMode: "main-coding", planning: true, expected: "plan" },
  { sourceMode: "other-custom", expected: "default" },
])(
  "a Claude round trip from OpenCode in $sourceMode uses $expected",
  async ({ sourceMode, expected, planning }) => {
    const f = await fixture({
      routed: true,
      currentMode: "bypassPermissions",
      startSavedMode: "bypassPermissions",
      modes: {
        p0: routingModes,
        p2: [
          { id: "main-coding", ...(planning ? { colorTier: "planning" } : {}) },
          { id: "other-custom" },
        ],
      },
      nextEntry: { provider: "p2", savedMode: "main-coding" },
    });
    await f.send("Move from Claude onto OpenCode", ownerRoutingAdmission);
    expect(f.live()?.config).toMatchObject({ provider: "p2", modeId: "main-coding" });
    if (sourceMode !== "main-coding")
      await f.manager.setAgentMode(f.agent.id, sourceMode, { kind: "owner-connection" });
    const routing = f.routing!.coordinator;
    const list = routing.list();
    routing.saveList({ ...list, entries: list.entries.toReversed() });
    await f.send("Return to Claude", ownerRoutingAdmission);
    expect(f.live()?.config).toMatchObject({ provider: "p0", modeId: expected });
  },
);

test.each([
  { savedMode: "bypassPermissions", expected: "bypassPermissions" },
  { savedMode: "removed", expected: undefined },
  { savedMode: "bypassPermissions", unreadable: true, expected: undefined },
])(
  "a modeless chat can fail over with saved mode $savedMode and unreadable=$unreadable",
  async ({ savedMode, expected, unreadable }) => {
    const f = await fixture({
      routed: true,
      failover: true,
      modes: { p2: routingModes },
      nextEntry: { provider: "p2", savedMode },
      unavailableCatalog: unreadable ? "p2" : undefined,
    });
    await f.send("Fail over without a current mode", ownerRoutingAdmission);
    expect(f.live()?.provider).toBe("p2");
    expect(f.live()?.config.modeId).toBe(expected);
  },
);

test.each([
  { mode: "default", expected: "bypassPermissions" },
  { mode: "custom-ask", colorTier: "safe", expected: "bypassPermissions" },
  { mode: "custom-plan", colorTier: "planning", expected: "plan" },
])(
  "failover can use $mode when the old session cannot read its modes",
  async ({ mode, colorTier, expected }) => {
    const f = await fixture({
      routed: true,
      failover: true,
      currentMode: mode,
      modes: { p0: colorTier ? [{ id: mode, colorTier }] : [], p2: routingModes },
      nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
    });
    f.loseSourceModes();
    await f.send("Fail over after the source signed out", ownerRoutingAdmission);
    expect(f.live()?.config).toMatchObject({ provider: "p2", modeId: expected });
  },
);

test.each([
  { name: "scheduled or agent-to-agent run", run: undefined, expected: "bypassPermissions" },
  {
    name: "detached Owner prompt",
    run: { routingEntryBlocked: false },
    expected: "bypassPermissions",
  },
  {
    name: "daemon restart recovery",
    run: { isRestartRecovery: true },
    expected: "bypassPermissions",
  },
  {
    name: "recovered non-owner prompt",
    run: { isRestartRecovery: true, routingEntryBlocked: true },
    expected: "default",
  },
  { name: "guest-owned chat", guest: true, expected: "default" },
  { name: "agent-created schedule with an ask-first ceiling", modeCeiling: 3, expected: "default" },
])("routing on a $name uses $expected", async ({ run, expected, guest, modeCeiling }) => {
  const f = await fixture({
    routed: true,
    currentMode: "default",
    modes: { p0: routingModes, p2: routingModes },
    nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
    guest,
    modeCeiling,
  });
  await f.send("Continue the task", run);
  expect(f.live()?.config).toMatchObject({ provider: "p2", modeId: expected });
  if (modeCeiling)
    expect(f.routing?.coordinator.chats.get(f.agent.id)?.modeCeiling).toBe(modeCeiling);
});

test.each([
  { name: "background", run: undefined, expected: "bypassPermissions" },
  { name: "non-owner connection", run: { routingEntryBlocked: true }, expected: "default" },
])("automatic failover for a $name turn uses $expected", async ({ run, expected }) => {
  const f = await fixture({
    routed: true,
    failover: true,
    currentMode: "default",
    modes: { p0: routingModes, p2: routingModes },
    nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
  });
  await f.send("Continue through the usage cap", run);
  expect(f.live()?.config).toMatchObject({ provider: "p2", modeId: expected });
});

async function createRoutedWorker(f: Awaited<ReturnType<typeof fixture>>, kind: "mcp" | "session") {
  const routing = f.routing!.coordinator;
  const list = routing.list();
  routing.saveList({ ...list, entries: list.entries.toReversed() });
  const { snapshot } = await createAgentCommand(
    {
      agentManager: f.manager,
      agentStorage: f.storage,
      logger: createTestLogger(),
      providerSnapshotManager: {
        async resolveCreateConfig(input) {
          return {
            modeId: input.selectMode ? input.selectMode(routingModes) : input.requestedMode,
            providerOptions: undefined,
          };
        },
      },
    },
    kind === "mcp"
      ? {
          kind,
          provider: "amble-routing",
          callerAgentId: f.agent.id,
          workspaceId: "workspace",
          cwd: f.agent.cwd,
          title: "Routed worker",
          notifyOnFinish: false,
        }
      : {
          kind,
          source: { kind: "agent-message", agentId: f.agent.id },
          config: { provider: "amble-routing", cwd: f.agent.cwd },
          workspaceId: "workspace",
          labels: {},
          provisionalTitle: null,
          firstAgentContext: { attachments: [] },
        },
  );
  return snapshot;
}

test.each(["mcp", "session"] as const)(
  "a restricted %s creator's routed child keeps its stored ceiling during failover",
  async (kind) => {
    const f = await fixture({
      routed: true,
      failover: true,
      currentMode: "default",
      startSavedMode: "default",
      modes: { p0: routingModes, p2: routingModes },
      nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
    });
    const child = await createRoutedWorker(f, kind);
    expect(child.config.modeId).toBe("default");
    expect(new RoutingChatStore({ home: child.cwd }).get(child.id)).toMatchObject({
      currentEntryId: "e1",
      modeCeiling: 3,
    });

    await f.manager.runAgent(child.id, "Continue after the source was limited");
    expect(f.manager.getAgent(child.id)?.config).toMatchObject({
      provider: "p2",
      modeId: "default",
    });
    expect(new RoutingChatStore({ home: child.cwd }).get(child.id)).toMatchObject({
      currentEntryId: "next",
      modeCeiling: 3,
    });
  },
);

test.each(["mcp", "session"] as const)(
  "a routed %s grandchild inherits the creator's stored ceiling after an Owner changes the creator's mode",
  async (kind) => {
    const f = await fixture({
      routed: true,
      currentMode: "bypassPermissions",
      modeCeiling: 3,
      startSavedMode: "bypassPermissions",
      modes: { p0: routingModes, p2: routingModes },
      nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
    });
    const grandchild = await createRoutedWorker(f, kind);
    expect(grandchild.config.modeId).toBe("default");
    expect(f.manager.getRoutingModeCeiling(grandchild.id)).toBe(3);
  },
);

test("an unrestricted bypass creator does not cap its routed child's failover", async () => {
  const f = await fixture({
    routed: true,
    failover: true,
    currentMode: "bypassPermissions",
    startSavedMode: "default",
    modes: { p0: routingModes, p2: routingModes },
    nextEntry: { provider: "p2", savedMode: "bypassPermissions" },
  });
  const child = await createRoutedWorker(f, "mcp");
  expect(child.config.modeId).toBe("default");
  expect(f.manager.getRoutingModeCeiling(child.id)).toBeUndefined();

  await f.manager.runAgent(child.id, "Continue after the source was limited");
  expect(f.manager.getAgent(child.id)?.config).toMatchObject({
    provider: "p2",
    modeId: "bypassPermissions",
  });
});

test("a chat with an approval still waiting is not carried on", async () => {
  const f = await fixture();
  await f.sendIntoLimit();
  f.live()!.pendingPermissions.set("waiting", {
    id: "waiting",
    provider: "p0",
    name: "Bash",
    kind: "tool",
  });

  await f.manager.chooseAgentModel(f.agent.id, "m-other", PICKED);

  expect(f.prompts).toHaveLength(1);
});

test("two quick picks carry the cut off request on once", async () => {
  const f = await fixture();
  await f.sendIntoLimit();

  await Promise.all([
    f.manager.chooseAgentModel(f.agent.id, "m-other", PICKED),
    f.manager.chooseAgentModel(f.agent.id, "m-third", PICKED),
  ]);
  await expect.poll(() => f.live()?.lifecycle).toBe("idle");
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(f.prompts).toHaveLength(2);
});

test("the carried on turn is held to the picker's own access check", async () => {
  const f = await fixture();
  await f.sendIntoLimit();
  const assertCanRun = vi.fn(() => {
    throw new Error("This device may not use that connection.");
  });

  await f.manager.continueOnProvider(
    f.agent.id,
    { provider: "p2" },
    { resumeCutOffTurn: { assertCanRun } },
  );
  await expect.poll(() => assertCanRun.mock.calls.length).toBeGreaterThan(0);

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0"]);
});

test("a routing entry that loosens the permission mode waits for the person", async () => {
  const f = await fixture({ currentMode: "default", modes: { p0: routingModes } });
  await f.sendIntoLimit();

  await f.manager.continueOnRouting(
    f.agent.id,
    {
      providerId: "p0",
      modelId: "new-model",
      modeId: "bypassPermissions",
      strategy: "priority",
      enrollment: { entryId: "e1", service: "codex", strategy: "priority" },
    },
    { ...ownerRoutingAdmission, ...PICKED },
  );
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(f.live()?.config.modeId).toBe("bypassPermissions");
  expect(f.prompts).toHaveLength(1);
  expect((await f.notices()).at(-1)).not.toContain("Picking up");
});

test("a request that was already carried on is not carried on again by a later move", async () => {
  const f = await fixture();
  await f.sendIntoLimit("Publish the release.");

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" }, PICKED);
  await expect.poll(() => f.prompts.length).toBe(2);
  await expect.poll(() => f.live()?.lifecycle).toBe("idle");
  // The carried on turn asks the new session to check before repeating any finished step, and
  // never replays the person's own message.
  expect(f.prompts[1].prompt).toContain("check whether that step already happened");
  expect(f.prompts[1].prompt).not.toContain("Publish the release.");

  await f.manager.continueOnProvider(f.agent.id, { provider: "p0" }, PICKED);
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(f.prompts).toHaveLength(2);
});

test("a chat whose reply finished is never carried on, even after an earlier failed switch", async () => {
  const f = await fixture();
  await f.send("Publish the release.");

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" }, PICKED);
  await f.manager.continueOnProvider(f.agent.id, { provider: "p0" }, PICKED);
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0"]);
});

test("the cut off request goes only to the connection the person picked", async () => {
  const f = await fixture();
  await f.sendIntoLimit();

  await f.manager.continueOnProvider(f.agent.id, { provider: "p2" }, PICKED);
  await expect.poll(() => f.live()?.lifecycle).toBe("idle");

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0", "p2"]);
  expect(f.creates.map((create) => create.provider)).toEqual(["p0", "p2"]);
});

test("an access check that fails once the new connection is open stops the request there", async () => {
  const f = await fixture();
  await f.sendIntoLimit();
  const assertCanRun = vi.fn(() => {
    if (f.creates.length >= 2) throw new Error("This device may not use that connection.");
  });

  await f.manager.continueOnProvider(
    f.agent.id,
    { provider: "p2" },
    { resumeCutOffTurn: { assertCanRun } },
  );
  await new Promise((resolve) => setTimeout(resolve, 50));

  expect(f.prompts.map((turn) => turn.provider)).toEqual(["p0"]);
});
