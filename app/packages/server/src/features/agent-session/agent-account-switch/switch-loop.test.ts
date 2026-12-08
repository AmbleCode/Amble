// The cross-request switching cap against the real agent manager and Amble Routing.
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import type {
  AgentClient,
  AgentPersistenceHandle,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import { createAmbleRouting, type AmbleRouting } from "../../routing/amble-routing/index.js";
import type { AutoRestartRequest } from "../../routing/auto-restart/index.js";

const MINUTE = 60_000;
const START = Date.UTC(2026, 10, 29, 18, 0, 0);
const PROVIDERS = ["p0", "p1", "p2"] as const;
const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: true,
  supportsToolInvocations: true,
};

const usageLimit = (wait: string) => `You've hit your usage limit. Resets in ${wait}.`;

async function fixture(kind: "routing" | "automatic", wait = "2h") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  const home = mkdtempSync(join(tmpdir(), "amble-switch-loop-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(home, "agents"), logger);
  await storage.initialize();
  const starts: string[] = [];
  const failures = new Map<string, string>(PROVIDERS.map((id) => [id, usageLimit(wait)]));

  class Session implements AgentSession {
    readonly capabilities = capabilities;
    private readonly listeners = new Set<(event: AgentStreamEvent) => void>();
    constructor(
      readonly provider: string,
      readonly config: AgentSessionConfig,
      readonly id: string = randomUUID(),
    ) {}
    async run(): Promise<never> {
      throw new Error("Use manager");
    }
    async startTurn() {
      starts.push(this.provider);
      const turnId = randomUUID();
      const error = failures.get(this.provider);
      setTimeout(() => {
        this.emit({ type: "turn_started", provider: this.provider, turnId });
        this.emit(
          error
            ? { type: "turn_failed", provider: this.provider, turnId, error }
            : { type: "turn_completed", provider: this.provider, turnId },
        );
      }, 0);
      return { turnId };
    }
    private emit(event: AgentStreamEvent) {
      for (const listener of this.listeners) listener(event);
    }
    subscribe(listener: (event: AgentStreamEvent) => void) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }
    async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}
    async getRuntimeInfo() {
      return { provider: this.provider, sessionId: this.id, model: this.config.model };
    }
    async getAvailableModes() {
      return [];
    }
    async getCurrentMode() {
      return this.config.modeId ?? null;
    }
    async setMode() {}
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
    PROVIDERS.map((provider) => {
      const client: AgentClient = {
        provider,
        capabilities,
        async isAvailable() {
          return true;
        },
        async fetchCatalog() {
          return { models: [], modes: [] };
        },
        async createSession(config) {
          return new Session(provider, config);
        },
        async resumeSession(handle: AgentPersistenceHandle, config) {
          return new Session(provider, { provider, cwd: home, ...config }, handle.sessionId);
        },
      };
      return [provider, client];
    }),
  );

  let routing!: AmbleRouting;
  const manager: AgentManager = new AgentManager({
    clients,
    providerDefinitions: {
      p0: { enabled: true, label: "Skylight", directKeySource: "codex" },
      p1: { enabled: true, label: "Robinson", directKeySource: "codex" },
      p2: { enabled: true, label: "Gemini Key", directKeySource: "codex" },
    },
    registry: storage,
    logger,
    ambleRouting: (routing = createAmbleRouting({
      home,
      now: () => Date.now(),
      timeZone: "America/Chicago",
      catalog: { describe: (id) => manager.describeRoutingConnection(id) },
    })).coordinator,
  });
  routing.service.handle({
    type: "lyre.routing.list.save.request",
    requestId: "save",
    list: {
      entries: PROVIDERS.map((providerId, index) => ({
        id: `e${index}`,
        providerId,
        label: providerId,
        // Separate accounts, so a routed chat may move between them in either direction.
        separateAccount: true,
      })),
    },
  });
  const planned: AutoRestartRequest[] = [];
  manager.setAutoRestart({
    plan: async (request) => {
      planned.push(request);
    },
    cancel: async () => {},
  });

  const agent = await manager.createAgent({ provider: "p0", cwd: home }, undefined, {
    workspaceId: undefined,
    ...(kind === "routing"
      ? {
          routing: {
            entryId: "e0",
            service: manager.describeRoutingConnection("p0")?.service ?? "",
            strategy: "priority" as const,
          },
        }
      : { labels: { "lyre.keys.autoFailover": "true" } }),
  });

  onTestFinished(async () => {
    manager.prepareForShutdown();
    if (manager.getAgent(agent.id)) await manager.closeAgent(agent.id);
    await manager.flushForShutdown();
    await storage.flush();
    vi.useRealTimers();
    rmSync(home, { recursive: true, force: true });
  });

  const notices = async () =>
    (await manager.getTimeline(agent.id)).flatMap((item) =>
      item.type === "notification" ? [item.message] : [],
    );
  return {
    manager,
    agentId: agent.id,
    starts,
    failures,
    planned,
    notices,
    provider: () => manager.getAgent(agent.id)?.provider,
    /** Account changes made so far: attempts on a different account than the one before. */
    changes: () => starts.filter((id, index) => index > 0 && starts[index - 1] !== id).length,
    loopNotices: async () =>
      (await notices()).filter((text) => text.startsWith("AGENT_KEY_FAILOVER_LOOP")),
    advance: (ms: number) => vi.setSystemTime(Date.now() + ms),
    send: () =>
      manager.runAgent(agent.id, "Finish my task", { clientMessageId: randomUUID() }).then(
        () => "completed" as const,
        () => "failed" as const,
      ),
  };
}

test("stops after four account changes in ten minutes, across requests", async () => {
  const f = await fixture("automatic");
  await f.send();
  await f.send();
  await f.send();
  await f.send();

  expect(f.changes()).toBe(4);
  expect((await f.loopNotices())[0]).toMatch(
    /^AGENT_KEY_FAILOVER_LOOP: This chat changed accounts 4 times in the last 10 minutes and kept hitting limits, so Amble stopped switching\. It stays on “[^”]+” and can switch again after about \d{1,2}:\d{2}\s?[AP]M\./,
  );
});

test("asks Auto Restart to continue at the soonest reset when the cap stops it", async () => {
  const f = await fixture("automatic");
  f.failures.set("p0", usageLimit("1h"));
  // A request tries each of the three accounts once, so it can change at most twice. Two requests
  // use the four changes; the third is the first to ask for a fifth.
  await f.send();
  await f.send();
  expect(f.changes()).toBe(4);
  expect(await f.loopNotices()).toEqual([]);
  await f.send();

  expect(f.changes()).toBe(4);
  expect(await f.loopNotices()).toHaveLength(1);
  const request = f.planned.at(-1)!;
  expect(request.source).toBe("automatic");
  expect(request.providerId).toBe(f.provider());
  // Every account the chat hit in the window, including the one that resets first.
  expect(request.accounts.map((account) => account.name).sort()).toEqual([
    "Gemini Key",
    "Robinson",
    "Skylight",
  ]);
  expect(request.accounts.find((account) => account.name === "Skylight")?.resetsAt).toBe(
    START + 60 * MINUTE,
  );
});

test("moves back once the window has passed and an account has reset", async () => {
  const f = await fixture("automatic");
  f.failures.set("p0", usageLimit("1h"));
  await f.send();
  await f.send();
  const stuck = f.provider();
  expect(stuck).not.toBe("p0");

  f.advance(61 * MINUTE);
  f.failures.delete("p0");
  expect(await f.send()).toBe("completed");
  expect(f.provider()).toBe("p0");
});

test("a completed reply starts the count again", async () => {
  const f = await fixture("automatic");
  f.failures.delete("p2");
  expect(await f.send()).toBe("completed");
  for (let round = 0; round < 4; round += 1) {
    const current = f.provider()!;
    const next = current === "p2" ? "p0" : "p2";
    f.failures.clear();
    for (const id of PROVIDERS) if (id !== next) f.failures.set(id, usageLimit("1m"));
    f.advance(2 * MINUTE);
    await f.send();
  }
  expect(await f.loopNotices()).toEqual([]);
});

test("the same cap holds for Amble Routing, returns to the top included", async () => {
  const f = await fixture("routing", "1m");
  await f.send();
  f.advance(2 * MINUTE);
  await f.send();
  f.advance(2 * MINUTE);
  await f.send();
  expect(f.changes()).toBe(4);
  expect((await f.loopNotices()).length).toBeGreaterThan(0);

  f.advance(11 * MINUTE);
  f.failures.delete("p0");
  expect(await f.send()).toBe("completed");
  expect(f.provider()).toBe("p0");
});

test("turning Automatic switching off and on again clears the count", async () => {
  const f = await fixture("automatic");
  await f.send();
  await f.send();
  const before = f.changes();
  await f.manager.setAutoKeyFailover(f.agentId, false);
  await f.manager.setAutoKeyFailover(f.agentId, true);
  await f.send();
  expect(f.changes()).toBeGreaterThan(before);
});
