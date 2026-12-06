import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { AgentManager } from "../../agent-manager.js";
import { AgentStorage } from "../../agent-storage.js";
import type { AgentStreamEvent } from "../../agent-sdk-types.js";
import { ClaudeAgentClient } from "./agent.js";

function gate() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

test.each(["replace", "rewind"] as const)(
  "F017 actual Claude manager bridge refuses %s while native ownership is uncertain",
  async (action) => {
    const directory = await mkdtemp(join(tmpdir(), "amble-claude-interruption-"));
    const logger = createTestLogger();
    const storage = new AgentStorage(join(directory, "agents"), logger);
    const entered = gate();
    const native = gate();
    const query = {
      next: vi.fn(() => new Promise<never>(() => {})),
      interrupt: vi
        .fn(async () => {})
        .mockImplementationOnce(() => {
          entered.resolve();
          return native.promise;
        }),
      return: vi.fn(async () => {}),
      close: vi.fn(),
      setPermissionMode: vi.fn(async () => {}),
      setModel: vi.fn(async () => {}),
      getContextUsage: vi.fn(async () => undefined),
      supportedModels: vi.fn(async () => [{ value: "opus", displayName: "Opus" }]),
      supportedCommands: vi.fn(async () => []),
      rewindFiles: vi.fn(async () => ({ canRewind: true })),
      cancelAsyncMessage: vi.fn(async () => true),
      [Symbol.asyncIterator]() {
        return this;
      },
    };
    const factory = vi.fn();
    factory.mockImplementation(() => query);
    const forkSession = vi.fn(async () => ({ sessionId: "fixture-fork" }));
    const client = new ClaudeAgentClient({
      logger,
      queryFactory: factory,
      resolveBinary: async () => "/fixture/claude",
      rewindSdk: { forkSession },
    });
    // Catalog qualification is independent; this fixture must never discover or launch providers.
    vi.spyOn(client, "fetchCatalog").mockResolvedValue({ models: [], modes: [] });
    client.isAvailable = async () => true;
    const manager = new AgentManager({
      clients: { claude: client },
      providerDefinitions: { claude: { enabled: true } },
      registry: storage,
      logger,
      rescueTimeouts: { interruptSessionMs: 10 },
    });
    const streams: AsyncGenerator<AgentStreamEvent>[] = [];
    let agentId: string | undefined;
    let mutation: Promise<{ accepted: boolean; error?: unknown }> | undefined;
    try {
      const agent = await manager.createAgent({ provider: "claude", cwd: directory }, undefined, {
        workspaceId: undefined,
      });
      agentId = agent.id;
      const session = agent.session;
      if (!session) throw new Error("Expected the actual Claude session");
      const providerStart = vi.spyOn(session, "startTurn");
      const providerRewind = vi.spyOn(session, "revertConversation");
      const stream = manager.streamAgent(agent.id, "native A", { clientMessageId: "native-a" });
      streams.push(stream);
      const started = await stream.next();
      expect(started.value).toMatchObject({ type: "turn_started" });
      const turnId = manager.getAgent(agent.id)?.activeForegroundTurnId;
      expect(turnId).toBeTruthy();
      const input = factory.mock.calls[0]![0] as { prompt: AsyncIterable<{ uuid: string }> };
      const prompt = await input.prompt[Symbol.asyncIterator]().next();
      if (prompt.done) throw new Error("Expected the submitted native prompt");
      const nativeSession = session as unknown as {
        routeSdkMessageFromPump(message: Record<string, unknown>): Promise<void>;
      };
      await nativeSession.routeSdkMessageFromPump({
        type: "command_lifecycle",
        command_uuid: prompt.value.uuid,
        state: "started",
      });
      await nativeSession.routeSdkMessageFromPump({
        type: "system",
        subtype: "init",
        session_id: "fixture-session",
        permissionMode: "default",
        model: "opus",
      });
      // Claude emits the submitted user echo on a timer; let it reach the timeline so
      // the row carries the provider message id a rewind resolves against.
      await new Promise<void>((resolve) => setTimeout(resolve, 10));

      vi.useFakeTimers();
      let mutationState = "pending";
      mutation = (async () => {
        if (action === "replace") {
          const replacement = await manager.replaceAgentRun(agent.id, "B must wait");
          streams.push(replacement);
          await replacement.next();
        } else {
          await manager.rewind(agent.id, "native-a", "conversation");
        }
      })().then(
        () => {
          mutationState = "accepted";
          return { accepted: true };
        },
        (error: unknown) => {
          mutationState = "refused";
          return { accepted: false, error };
        },
      );
      await entered.promise;
      expect({
        mutationState,
        owner: manager.getAgent(agent.id)?.activeForegroundTurnId,
        starts: providerStart.mock.calls.length,
      }).toEqual({ mutationState: "pending", owner: turnId, starts: 1 });
      expect(providerRewind).not.toHaveBeenCalled();
      expect(query.cancelAsyncMessage).not.toHaveBeenCalled();

      native.reject(new Error("native A still owns its foreground work"));
      // Advance the manager's real bounded-wait policy through the fake clock, not a sleep.
      await vi.advanceTimersByTimeAsync(11);
      const result = await mutation;
      expect(result.accepted).toBe(false);
      expect(String(result.error)).toContain("cancellation was not acknowledged");
      expect(manager.getAgent(agent.id)).toMatchObject({
        lifecycle: "running",
        activeForegroundTurnId: turnId,
      });
      expect(providerStart).toHaveBeenCalledTimes(1);
      expect(providerRewind).not.toHaveBeenCalled();
      expect(forkSession).not.toHaveBeenCalled();
      expect(query.close).not.toHaveBeenCalled();
      expect(query.return).not.toHaveBeenCalled();
      expect(factory).toHaveBeenCalledTimes(1);
    } finally {
      native.resolve();
      await native.promise.catch(() => undefined);
      // Any failed assertion still releases the exact control before fixture shutdown.
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(11);
      await mutation;
      vi.useRealTimers();
      if (agentId) await manager.closeAgent(agentId);
      for (const stream of streams) await stream.return(undefined);
      await manager.flush();
      await storage.flush();
      await rm(directory, { recursive: true, force: true });
    }
  },
);
