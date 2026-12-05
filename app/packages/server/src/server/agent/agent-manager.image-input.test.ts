// Guarded responsibility attention is tested through real Manager/Storage below;
// the scripted client does not launch a configured provider or external service.

import { expect, onTestFinished, test, vi } from "vitest";
import {
  prepareAgentMessage,
  formatAgentMessage,
  formatSystemNotificationPrompt,
} from "./agent-messages/index.js";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, promises as fs } from "node:fs";
import { join, resolve as resolvePath } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import {
  createClientChannel,
  createDaemonChannel,
  exportPublicKey,
  generateKeyPair,
  type Transport,
} from "@getpaseo/relay/e2ee";

import { createTestLogger } from "../../test-utils/test-logger.js";
import { LYRE_PRODUCT_LANGUAGE_INSTRUCTIONS } from "../../features/knowledge-and-memory/project-instructions/design-document.js";
import {
  LYRE_CAPABILITY_INSTRUCTIONS,
  LYRE_FILE_PATH_REQUEST_RULE,
} from "../../features/agent-session/agent-capabilities/index.js";
import {
  AgentManager,
  AgentManagerShuttingDownError,
  commandMayHaveChangedExternalState,
  type AgentManagerEvent,
  type ManagedAgent,
} from "./agent-manager.js";
import { AgentStorage } from "./agent-storage.js";
import { deriveAgentMcpCapability } from "./runtime-mcp-config.js";
import {
  declareRuntimeMcpServer,
  projectMcpServers,
} from "../../features/mcp/mcp-servers/index.js";
import { InMemoryAgentTimelineStore } from "./agent-timeline-store.js";
import { toAgentPayload, toStoredAgentRecord } from "./agent-projections.js";
import { projectTimelineRows } from "./timeline-projection.js";
import { getOpenAgentTabLabel, PARENT_AGENT_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import type { NativeReviewReport } from "@getpaseo/protocol/provider-workbench";
import { startAgentRun } from "./agent-prompt.js";
import { StaleProviderSessionError } from "./stale-provider-session-error.js";
import { ensureAgentLoaded, ensureUnarchivedAgentLoaded } from "./agent-loading.js";
import type { StoredAgentRecord } from "./agent-storage.js";
import type {
  AgentTimelineFetchOptions,
  AgentTimelineFetchResult,
  AgentTimelineRow,
  AgentTimelineStore,
} from "./agent-timeline-store-types.js";
import type {
  AgentClient,
  AgentCreateSessionOptions,
  AgentFeature,
  AgentLaunchContext,
  AgentPromptInput,
  AgentProvider,
  AgentPersistenceHandle,
  AgentRunOptions,
  AgentImageInputFiles,
  AgentResumeSessionOptions,
  AgentRunResult,
  AgentSession,
  AgentSessionConfig,
  AgentSlashCommand,
  AgentStreamEvent,
  AgentTimelineItem,
  ImportProviderSessionInput,
  ImportProviderSessionContext,
  ResolveAgentDefaultModeInput,
} from "./agent-sdk-types.js";
import type { PaseoToolCatalog } from "./tools/types.js";
import type { ProviderDefinition } from "./provider-registry.js";
import { wrapSessionProvider } from "./provider-registry.js";
import { validateBeforeRequest } from "../plugins/lifecycle/index.js";
import { buildConfigOverrides, buildSessionConfig } from "../persistence-hooks.js";
import {
  HostImageValidator,
  ImageInputError,
  InputImageStaging,
  type ImageInputStagingOwner,
} from "../../features/file-previews/image-input/index.js";

const logger = createTestLogger();

const DESKTOP_OPEN_AGENT_TAB_LABEL = getOpenAgentTabLabel("desktop-client");

const IMAGE_VALIDATION_PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";
function imageValidationPrompt(): AgentPromptInput {
  return [
    { type: "text", text: "Keep the complete draft" },
    { type: "image", data: IMAGE_VALIDATION_PNG, mimeType: "image/png" },
  ];
}
function pendingImageValidator() {
  const entered = deferred<void>();
  const release = deferred<void>();
  let signal: AbortSignal | undefined;
  const owner = new HostImageValidator({
    validate: async (_images, incoming) => {
      signal = incoming;
      entered.resolve();
      await new Promise<void>((resolve, reject) => {
        const abort = () => reject(new ImageInputError("IMAGE_ATTACHMENT_VALIDATION_CANCELED"));
        incoming.addEventListener("abort", abort, { once: true });
        void release.promise.then(() => {
          incoming.removeEventListener("abort", abort);
          resolve();
          return undefined;
        });
        if (incoming.aborted) abort();
      });
    },
  });
  return {
    owner,
    entered,
    release,
    get signal() {
      return signal;
    },
  };
}
async function imageValidationHarness(
  owner: HostImageValidator,
  imageInputStaging?: ImageInputStagingOwner,
  provider = "codex",
) {
  const workdir = mkdtempSync(join(tmpdir(), "agent-image-validation-"));
  const session = new SteeringTestSession({ provider, cwd: workdir });
  const client = new (class extends TestAgentClient {
    override async createSession(): Promise<AgentSession> {
      return session;
    }
  })();
  const manager = new AgentManager({
    clients: { [provider]: client },
    imageValidator: owner,
    imageInputStaging,
    logger,
  });
  const agent = await manager.createAgent({ provider, cwd: workdir }, undefined, {
    workspaceId: undefined,
  });
  return {
    manager,
    session,
    agentId: agent.id,
    async close() {
      manager.prepareForShutdown();
      await manager.closeAgent(agent.id);
      await manager.flushForShutdown();
      rmSync(workdir, { recursive: true, force: true });
    },
  };
}
test("Claude image turns can start without a destination review after host validation", async () => {
  const harness = await imageValidationHarness(
    new HostImageValidator({ validate: async () => undefined }),
    undefined,
    "claude",
  );
  try {
    const run = harness.manager.runAgent(harness.agentId, imageValidationPrompt());
    void run.catch(() => undefined);
    await harness.manager.waitForAgentRunStart(harness.agentId);
    expect(harness.session.startCount).toBe(1);
    harness.session.pushEvent({
      type: "turn_completed",
      provider: "claude",
      turnId: "active-turn-1",
    });
    await run;
  } finally {
    await harness.close();
  }
});
async function startImageValidationInitial(
  harness: Awaited<ReturnType<typeof imageValidationHarness>>,
) {
  const run = drainAsyncGenerator(harness.manager.streamAgent(harness.agentId, "initial text"));
  void run.catch(() => undefined);
  await harness.manager.waitForAgentRunStart(harness.agentId);
  return { run };
}

function dispatchImageValidationTest(
  harness: Awaited<ReturnType<typeof imageValidationHarness>>,
  path: string,
  prompt: AgentPromptInput,
  options?: AgentRunOptions,
) {
  if (path === "start") return harness.manager.runAgent(harness.agentId, prompt, options);
  if (path === "steer") return harness.manager.steerAgentRun(harness.agentId, prompt, options);
  return harness.manager.steerOrReplaceActiveTurn(harness.agentId, prompt, options);
}

async function inputStagingHarness() {
  const retained = new Set<number>();
  let count = 0;
  const owner = new InputImageStaging({
    files: {
      initialize: async () => undefined,
      createRequest: () => {
        const id = count++;
        retained.add(id);
        return {
          materialize: () => ({ path: `private-request-${id}/input.png` }),
          dispose: () => {
            retained.delete(id);
          },
        };
      },
      dispose: () => undefined,
    },
  });
  const harness = await imageValidationHarness(
    new HostImageValidator({ validate: async () => undefined }),
    owner,
  );
  harness.session.stageImages = true;
  return { ...harness, retained };
}

test.each(["start", "steer", "steer-or-replace"])(
  "image input staging retains admitted %s files until ownership revocation",
  async (path) => {
    const harness = await inputStagingHarness();
    const delivery = new AbortController();
    const ownership = new AbortController();
    let active: Promise<unknown> | undefined;
    try {
      if (path !== "start") active = (await startImageValidationInitial(harness)).run;
      const dispatched = dispatchImageValidationTest(harness, path, imageValidationPrompt(), {
        imageValidationSignal: delivery.signal,
        imageInputOwnershipSignal: ownership.signal,
      });
      if (path === "start") {
        active = dispatched;
        void active.catch(() => undefined);
        await harness.manager.waitForAgentRunStart(harness.agentId);
      } else await dispatched;
      expect(harness.retained.size).toBe(1);
      delivery.abort();
      expect(harness.retained.size).toBe(1);
      expect(harness.session.interruptCount).toBe(0);
      ownership.abort();
      expect(harness.retained.size).toBe(0);
      harness.session.pushEvent({
        type: "turn_completed",
        provider: "codex",
        turnId: "active-turn-1",
      });
      await active;
    } finally {
      await harness.close();
    }
  },
);

test.each(["start", "steer", "steer-or-replace"])(
  "provider-accepted image %s survives delivery loss while its result is held",
  async (path) => {
    const harness = await inputStagingHarness();
    const delivery = new AbortController();
    const ownership = new AbortController();
    const providerAccepted = deferred<void>();
    const releaseReply = deferred<void>();
    let active: Promise<unknown> | undefined;
    try {
      if (path !== "start") active = (await startImageValidationInitial(harness)).run;
      if (path === "start") {
        const start = harness.session.startTurn.bind(harness.session);
        vi.spyOn(harness.session, "startTurn").mockImplementation(async (prompt, options) => {
          const result = await start(prompt, options);
          providerAccepted.resolve();
          await releaseReply.promise;
          return result;
        });
      } else {
        const steer = harness.session.steerActiveTurn.bind(harness.session);
        vi.spyOn(harness.session, "steerActiveTurn").mockImplementation(async (prompt, options) => {
          const result = await steer(prompt, options);
          if (result.status !== "accepted") throw new Error("Expected a verified steer reply");
          providerAccepted.resolve();
          await releaseReply.promise;
          return result;
        });
      }
      const dispatched = dispatchImageValidationTest(harness, path, imageValidationPrompt(), {
        clientMessageId: `held-image-${path}`,
        imageValidationSignal: delivery.signal,
        imageInputOwnershipSignal: ownership.signal,
      });
      void dispatched.catch(() => undefined);
      if (path === "start") active = dispatched;
      await providerAccepted.promise;
      expect(harness.retained.size).toBe(1);
      expect(harness.session.startCount).toBe(1);
      expect(harness.session.steerCount).toBe(path === "start" ? 0 : 1);

      delivery.abort();
      expect(harness.retained.size).toBe(1);
      expect(() => harness.session.imageFileCapabilities.at(-1)!.assertActive()).not.toThrow();
      releaseReply.resolve();
      if (path === "start") await harness.manager.waitForAgentRunStart(harness.agentId);
      else
        await expect(dispatched).resolves.toEqual({
          status: path === "steer" ? "accepted" : "steered",
        });

      expect(harness.session.startCount).toBe(1);
      expect(harness.session.steerCount).toBe(path === "start" ? 0 : 1);
      ownership.abort();
      expect(harness.retained.size).toBe(0);
      expect(() => harness.session.imageFileCapabilities.at(-1)!.assertActive()).toThrow(
        "IMAGE_ATTACHMENT_VALIDATION_CANCELED",
      );
      harness.session.pushEvent({
        type: "turn_completed",
        provider: "codex",
        turnId: "active-turn-1",
      });
      await active;
    } finally {
      releaseReply.resolve();
      await harness.close();
      await active?.catch(() => undefined);
    }
  },
);

test.each(["lost-reply", "missing-ack"] as const)(
  "image final write retains %s foreground input until its actual terminal",
  async (reply) => {
    const harness = await inputStagingHarness();
    const delivery = new AbortController();
    const written = deferred<void>();
    const loseReply = deferred<void>();
    const failover = vi
      .spyOn(
        harness.manager as unknown as {
          failoverAfterTurnFailure: (...args: unknown[]) => Promise<void>;
        },
        "failoverAfterTurnFailure",
      )
      .mockResolvedValue(undefined);
    let writes = 0;
    vi.spyOn(harness.session, "startTurn").mockImplementation(async (prompt, options) => {
      if (Array.isArray(prompt))
        for (const block of prompt)
          if (block.type === "image") options!.imageInputFiles!.materialize(block);
      options!.imageInputFiles!.finalWrite!.write("unknown-owning-turn", () => {
        writes += 1;
        written.resolve();
      });
      await loseReply.promise;
      if (reply === "missing-ack") return { turnId: "unknown-owning-turn" };
      throw new Error("response lost after write");
    });
    const run = harness.manager.runAgent(harness.agentId, imageValidationPrompt(), {
      clientMessageId: "unknown-image",
      imageValidationSignal: delivery.signal,
    });
    const unknown = expect(run).rejects.toThrow("agent_request_outcome_unknown");
    try {
      await written.promise;
      delivery.abort();
      expect(harness.retained.size).toBe(1);
      loseReply.resolve();
      await unknown;
      expect(harness.retained.size).toBe(1);
      expect(writes).toBe(1);
      expect(failover).not.toHaveBeenCalled();
      expect(harness.manager.hasInFlightRun(harness.agentId)).toBe(true);
      await expect(harness.manager.waitForAgentRunStart(harness.agentId)).rejects.toThrow(
        "no pending run",
      );
      const terminal = deferred<void>();
      const unsubscribe = harness.manager.subscribe(
        (event) => {
          if (
            event.type === "agent_stream" &&
            event.agentId === harness.agentId &&
            event.event.type === "turn_completed"
          )
            terminal.resolve();
        },
        { agentId: harness.agentId, replayState: false },
      );
      harness.session.pushEvent({
        type: "turn_completed",
        provider: "codex",
        turnId: "unknown-owning-turn",
      });
      await terminal.promise;
      unsubscribe();
      expect(harness.retained.size).toBe(0);
      expect(writes).toBe(1);
    } finally {
      loseReply.resolve();
      await run.catch(() => undefined);
      failover.mockRestore();
      await harness.close();
    }
  },
);

test.each(["matching", "sibling", "replaced-runtime"] as const)(
  "image final write drains only its exact staged terminal: %s",
  async (terminalCase) => {
    const harness = await inputStagingHarness();
    const ownership = new AbortController();
    const written = deferred<void>();
    const loseReply = deferred<void>();
    const persistenceEntered = deferred<void>();
    const releasePersistence = deferred<void>();
    const internals = harness.manager as unknown as {
      agents: Map<string, { session: AgentSession }>;
      appendSystemErrorTimelineMessage: (...args: unknown[]) => Promise<void>;
    };
    const agent = internals.agents.get(harness.agentId)!;
    const streamEvents: AgentStreamEvent[] = [];
    const unsubscribe = harness.manager.subscribe(
      (event) => {
        if (event.type === "agent_stream" && event.agentId === harness.agentId)
          streamEvents.push(event.event);
      },
      { agentId: harness.agentId, replayState: false },
    );
    const persistence = vi
      .spyOn(internals, "appendSystemErrorTimelineMessage")
      .mockImplementation(async () => {
        persistenceEntered.resolve();
        await releasePersistence.promise;
      });
    vi.spyOn(harness.session, "startTurn").mockImplementation(async (prompt, options) => {
      if (Array.isArray(prompt))
        for (const block of prompt)
          if (block.type === "image") options!.imageInputFiles!.materialize(block);
      options!.imageInputFiles!.finalWrite!.write("unknown-staged-turn", () => written.resolve());
      await loseReply.promise;
      throw new Error("written request response lost");
    });
    const run = harness.manager.runAgent(harness.agentId, imageValidationPrompt(), {
      imageInputOwnershipSignal: ownership.signal,
    });
    const unknown = expect(run).rejects.toThrow("agent_request_outcome_unknown");
    try {
      await written.promise;
      harness.session.pushEvent({
        type: "turn_completed",
        provider: "codex",
        turnId: terminalCase === "sibling" ? "unrelated-sibling-turn" : "unknown-staged-turn",
      });
      loseReply.resolve();
      await persistenceEntered.promise;
      if (terminalCase === "replaced-runtime")
        agent.session = new SteeringTestSession({ provider: "codex", cwd: process.cwd() });
      releasePersistence.resolve();
      await unknown;
      expect(streamEvents.some((event) => event.type === "turn_failed")).toBe(false);
      if (terminalCase === "matching") {
        expect(streamEvents.filter((event) => event.type === "turn_completed")).toEqual([
          expect.objectContaining({ turnId: "unknown-staged-turn" }),
        ]);
        expect(harness.retained.size).toBe(0);
        expect(harness.manager.hasInFlightRun(harness.agentId)).toBe(false);
      } else {
        expect(streamEvents.some((event) => event.type === "turn_completed")).toBe(false);
        expect(harness.retained.size).toBe(1);
        ownership.abort();
        expect(harness.retained.size).toBe(0);
      }
    } finally {
      loseReply.resolve();
      releasePersistence.resolve();
      await run.catch(() => undefined);
      ownership.abort();
      persistence.mockRestore();
      unsubscribe();
      agent.session = harness.session;
      await harness.close();
    }
  },
);
test.each(["turn_completed", "turn_failed", "turn_canceled"] as const)(
  "image input staging disposes files on the actual %s event",
  async (type) => {
    const harness = await inputStagingHarness();
    const attention = vi.fn();
    harness.manager.setAgentAttentionCallback(attention);
    try {
      const run = drainAsyncGenerator(
        harness.manager.streamAgent(harness.agentId, imageValidationPrompt()),
      );
      void run.catch(() => undefined);
      await harness.manager.waitForAgentRunStart(harness.agentId);
      expect(harness.retained.size).toBe(1);
      if (type === "turn_failed") {
        harness.session.pushEvent({
          type,
          provider: "codex",
          turnId: "active-turn-1",
          error: "provider rejected",
        });
      } else if (type === "turn_canceled") {
        harness.session.pushEvent({
          type,
          provider: "codex",
          turnId: "active-turn-1",
          reason: "interrupted",
        });
      } else {
        harness.session.pushEvent({ type, provider: "codex", turnId: "active-turn-1" });
      }
      await run;
      expect(harness.retained.size).toBe(0);
      expect(attention.mock.calls.map(([event]) => event.reason)).toEqual(
        type === "turn_canceled" ? [] : [type === "turn_completed" ? "finished" : "error"],
      );
    } finally {
      await harness.close();
    }
  },
);

test("image input staging cleans an unavailable steer without deleting its admitted sibling", async () => {
  const harness = await inputStagingHarness();
  try {
    const run = drainAsyncGenerator(
      harness.manager.streamAgent(harness.agentId, imageValidationPrompt()),
    );
    void run.catch(() => undefined);
    await harness.manager.waitForAgentRunStart(harness.agentId);
    harness.session.steerResult = "unavailable";
    await expect(
      harness.manager.steerAgentRun(harness.agentId, imageValidationPrompt()),
    ).resolves.toEqual({ status: "unavailable" });
    expect([...harness.retained]).toEqual([0]);
    harness.session.pushEvent({
      type: "turn_completed",
      provider: "codex",
      turnId: "active-turn-1",
    });
    await run;
    expect(harness.retained.size).toBe(0);
  } finally {
    await harness.close();
  }
});

test("image input staging cancels pending provider preparation with zero late dispatch", async () => {
  const harness = await inputStagingHarness();
  const entered = deferred<void>();
  const release = deferred<void>();
  const source = new AbortController();
  vi.spyOn(harness.session, "startTurn").mockImplementation(async (prompt, options) => {
    if (Array.isArray(prompt))
      for (const image of prompt) {
        if (image.type === "image") options!.imageInputFiles!.materialize(image);
      }
    entered.resolve();
    await release.promise;
    options!.imageInputFiles!.assertActive();
    throw new Error("Must not reach provider dispatch");
  });
  try {
    const run = harness.manager.runAgent(harness.agentId, imageValidationPrompt(), {
      imageValidationSignal: source.signal,
    });
    const denied = expect(run).rejects.toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
    await entered.promise;
    expect(harness.retained.size).toBe(1);
    source.abort();
    expect(harness.retained.size).toBe(0);
    release.resolve();
    await denied;
    expect(harness.session.startCount).toBe(0);
  } finally {
    release.resolve();
    await harness.close();
  }
});

test.each(["start", "steer", "steer-or-replace"])(
  "image validation denies the complete %s egress before provider dispatch",
  async (path) => {
    const owner = new HostImageValidator({
      validate: async () => {
        throw new ImageInputError("IMAGE_ATTACHMENT_INVALID");
      },
    });
    const harness = await imageValidationHarness(owner);
    try {
      if (path !== "start") await startImageValidationInitial(harness);
      const original = imageValidationPrompt();
      const result = dispatchImageValidationTest(harness, path, original);
      await expect(result).rejects.toThrow("IMAGE_ATTACHMENT_INVALID");
      expect(harness.session.startCount).toBe(path === "start" ? 0 : 1);
      expect(harness.session.steerCount).toBe(0);
      expect(harness.session.interruptCount).toBe(0);
      expect(original).toEqual(imageValidationPrompt());
    } finally {
      await harness.close();
    }
  },
);

test.each(["stop", "close", "shutdown", "source"])(
  "image validation cancels pending start on %s with zero late provider calls",
  async (action) => {
    const pending = pendingImageValidator();
    const harness = await imageValidationHarness(pending.owner);
    const source = new AbortController();
    try {
      const result = harness.manager.runAgent(harness.agentId, imageValidationPrompt(), {
        imageValidationSignal: source.signal,
      });
      const rejection = expect(result).rejects.toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
      await pending.entered.promise;
      if (action === "stop") await harness.manager.cancelAgentRun(harness.agentId);
      else if (action === "close") await harness.manager.closeAgent(harness.agentId);
      else if (action === "shutdown") harness.manager.prepareForShutdown();
      else source.abort();
      expect(pending.signal?.aborted).toBe(true);
      pending.release.resolve();
      await rejection;
      expect(harness.session.startCount).toBe(0);
    } finally {
      pending.release.resolve();
      await harness.close();
    }
  },
);

test.each(["start", "steer", "steer-or-replace"])(
  "image validation rechecks revoked authority after %s native completion",
  async (path) => {
    const pending = pendingImageValidator();
    const harness = await imageValidationHarness(pending.owner);
    let active = true;
    const options = {
      assertCanRun: () => {
        if (!active) throw new Error("REVOKED");
      },
    };
    try {
      if (path !== "start") await startImageValidationInitial(harness);
      const result = dispatchImageValidationTest(harness, path, imageValidationPrompt(), options);
      const rejection = expect(result).rejects.toThrow("REVOKED");
      await pending.entered.promise;
      active = false;
      pending.release.resolve();
      await rejection;
      expect(harness.session.startCount).toBe(path === "start" ? 0 : 1);
      expect(harness.session.steerCount).toBe(0);
    } finally {
      pending.release.resolve();
      await harness.close();
    }
  },
);

test.each(["steer", "steer-or-replace"])(
  "image validation denies %s when the original turn ends during native work",
  async (path) => {
    const pending = pendingImageValidator();
    const harness = await imageValidationHarness(pending.owner);
    try {
      await startImageValidationInitial(harness);
      const result =
        path === "steer"
          ? harness.manager.steerAgentRun(harness.agentId, imageValidationPrompt())
          : harness.manager.steerOrReplaceActiveTurn(harness.agentId, imageValidationPrompt());
      const rejection = expect(result).rejects.toThrow("IMAGE_ATTACHMENT_VALIDATION_CANCELED");
      await pending.entered.promise;
      harness.session.pushEvent({
        type: "turn_completed",
        provider: "codex",
        turnId: "active-turn-1",
      });
      pending.release.resolve();
      await rejection;
      expect(harness.session.steerCount).toBe(0);
      expect(harness.session.startCount).toBe(1);
      expect(harness.session.interruptCount).toBe(0);
    } finally {
      pending.release.resolve();
      await harness.close();
    }
  },
);

test("image validation snapshots successful dispatch and keeps its signal outside provider options", async () => {
  const pending = pendingImageValidator();
  const harness = await imageValidationHarness(pending.owner);
  const start = vi.spyOn(harness.session, "startTurn");
  const source = new AbortController();
  try {
    const original = imageValidationPrompt();
    const run = drainAsyncGenerator(
      harness.manager.streamAgent(harness.agentId, original, {
        imageValidationSignal: source.signal,
      }),
    );
    void run.catch(() => undefined);
    await pending.entered.promise;
    if (Array.isArray(original) && original[1]?.type === "image") original[1].data = "changed";
    pending.release.resolve();
    await harness.manager.waitForAgentRunStart(harness.agentId);
    expect(harness.session.startPrompts).toEqual([imageValidationPrompt()]);
    expect(start).toHaveBeenCalledWith(imageValidationPrompt(), {
      imageInputFiles: expect.objectContaining({
        materialize: expect.any(Function),
        assertActive: expect.any(Function),
      }),
    });
    expect(start.mock.calls[0][1]).not.toHaveProperty("imageValidationSignal");
    expect(start.mock.calls[0][1]).not.toHaveProperty("imageInputOwnershipSignal");
    source.abort();
    expect(harness.session.interruptCount).toBe(0);
    harness.session.pushEvent({
      type: "turn_completed",
      provider: "codex",
      turnId: "active-turn-1",
    });
    await run;
  } finally {
    pending.release.resolve();
    await harness.close();
  }
});

test("image validation prevents synchronous out-of-band image bypass", async () => {
  const harness = await imageValidationHarness(
    new HostImageValidator({ validate: async () => undefined }),
  );
  const handler = vi.fn(() => ({ run: async () => undefined }));
  Object.assign(harness.session, { tryHandleOutOfBand: handler });
  try {
    await expect(
      harness.manager.tryRunOutOfBand(harness.agentId, imageValidationPrompt()),
    ).resolves.toBe(false);
    expect(handler).not.toHaveBeenCalled();
  } finally {
    await harness.close();
  }
});
const MOBILE_OPEN_AGENT_TAB_LABEL = getOpenAgentTabLabel("mobile-client");

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function drainAsyncGenerator<T>(generator: AsyncGenerator<T>): Promise<void> {
  for await (const _ of generator) {
    // Drain provider events while AgentManager subscribers observe them.
  }
}

function waitForAgentLifecycle(
  manager: AgentManager,
  agentId: string,
  lifecycle: ManagedAgent["lifecycle"],
): Promise<void> {
  return new Promise<void>((resolve) => {
    const unsubscribe = manager.subscribe(
      (event) => {
        if (
          event.type === "agent_state" &&
          event.agent.id === agentId &&
          event.agent.lifecycle === lifecycle
        ) {
          unsubscribe();
          resolve();
        }
      },
      { agentId, replayState: false },
    );
  });
}

const TEST_CAPABILITIES = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsSessionListing: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: false,
} as const;

class RecordingTimelineStore implements AgentTimelineStore {
  readonly writes: AgentTimelineRow[][] = [];
  private readonly memory = new InMemoryAgentTimelineStore();

  private ensure(agentId: string): void {
    if (!this.memory.has(agentId)) this.memory.initialize(agentId);
  }

  async appendCommitted(
    agentId: string,
    item: AgentTimelineItem,
    options?: { timestamp?: string; turnId?: string },
  ): Promise<AgentTimelineRow> {
    this.ensure(agentId);
    return this.memory.append(agentId, item, options);
  }

  async fetchCommitted(
    agentId: string,
    options?: AgentTimelineFetchOptions,
  ): Promise<AgentTimelineFetchResult> {
    this.ensure(agentId);
    return this.memory.fetch(agentId, options);
  }

  async getLatestCommittedSeq(agentId: string): Promise<number> {
    return this.memory.has(agentId) ? (this.memory.getRows(agentId).at(-1)?.seq ?? 0) : 0;
  }

  async getCommittedRows(agentId: string): Promise<AgentTimelineRow[]> {
    return this.memory.has(agentId) ? this.memory.getRows(agentId) : [];
  }

  async getLastItem(agentId: string): Promise<AgentTimelineItem | null> {
    return this.memory.has(agentId) ? this.memory.getLastItem(agentId) : null;
  }

  async getLastAssistantMessage(agentId: string): Promise<string | null> {
    return this.memory.has(agentId) ? this.memory.getLastAssistantMessage(agentId) : null;
  }

  async deleteAgent(agentId: string): Promise<void> {
    this.memory.delete(agentId);
  }

  async bulkInsert(agentId: string, rows: readonly AgentTimelineRow[]): Promise<void> {
    this.writes.push(rows.map((row) => ({ ...row })));
    this.ensure(agentId);
    for (const row of rows) {
      this.memory.append(agentId, row.item, { timestamp: row.timestamp, turnId: row.turnId });
    }
  }

  async updateCommittedRow(agentId: string, row: AgentTimelineRow): Promise<void> {
    this.ensure(agentId);
    const rows: AgentTimelineRow[] = this.memory.getRows(agentId);
    const index = rows.findIndex((candidate) => candidate.seq === row.seq);
    if (index >= 0) {
      rows[index] = row;
      this.memory.initialize(agentId, { rows });
    }
  }
}

function createFeature(args: { id: string; label: string; value: boolean }): AgentFeature {
  return { type: "toggle", id: args.id, label: args.label, value: args.value };
}

function expectArchivedAgentRecord(
  record: StoredAgentRecord | null,
  expectedLastStatus: "closed" | "idle",
): void {
  expect(record).not.toBeNull();
  expect(record?.archivedAt).toEqual(
    expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/),
  );
  expect(record?.lastStatus).toBe(expectedLastStatus);
  expect(record?.requiresAttention).toBe(false);
  expect(record?.attentionReason).toBeNull();
  expect(record?.attentionTimestamp).toBeNull();
}

class TestAgentClient implements AgentClient {
  readonly provider: AgentProvider;
  readonly capabilities: AgentClient["capabilities"] = TEST_CAPABILITIES;
  readonly createdConfigs: AgentSessionConfig[] = [];
  readonly resumeOverrides: Array<Partial<AgentSessionConfig> | undefined> = [];

  constructor(provider: AgentProvider = "codex") {
    this.provider = provider;
  }

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    this.createdConfigs.push(config);
    return new TestAgentSession(config);
  }

  async fetchCatalog() {
    return {
      models: [
        { provider: this.provider, id: "gpt-5.4", label: "GPT-5.4", isDefault: true },
        { provider: this.provider, id: "gpt-5.4-mini", label: "GPT-5.4 Mini" },
        { provider: this.provider, id: "gpt-5.2-codex", label: "GPT-5.2 Codex" },
      ],
      modes: [],
    };
  }

  async resumeSession(
    _handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
    _launchContext?: AgentLaunchContext,
  ): Promise<AgentSession> {
    this.resumeOverrides.push(config);
    return new TestAgentSession({
      provider: this.provider,
      cwd: config?.cwd ?? process.cwd(),
      daemonAppendSystemPrompt: config?.daemonAppendSystemPrompt,
    });
  }
}

class SessionRecordingAgentClient extends TestAgentClient {
  readonly sessions: TestAgentSession[] = [];

  override async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    const session = new TestAgentSession(config);
    this.sessions.push(session);
    return session;
  }
}

class HeldAgentCreationClient extends TestAgentClient {
  private readonly creationStarted = deferred<void>();
  private readonly creationAllowed = deferred<void>();
  createdSessionClosed = false;

  override async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    const recordSessionClosed = () => {
      this.createdSessionClosed = true;
    };
    const session = new (class extends TestAgentSession {
      override async close(): Promise<void> {
        recordSessionClosed();
      }
    })(config);
    this.creationStarted.resolve();
    await this.creationAllowed.promise;
    return session;
  }

  waitForCreationToStart(): Promise<void> {
    return this.creationStarted.promise;
  }

  finishCreating(): void {
    this.creationAllowed.resolve();
  }
}

class HeldAgentCreationAndCloseClient extends TestAgentClient {
  private readonly creationStarted = deferred<void>();
  private readonly creationAllowed = deferred<void>();
  private readonly closeStarted = deferred<void>();
  private readonly closeAllowed = deferred<void>();

  override async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    this.creationStarted.resolve();
    await this.creationAllowed.promise;
    const signalCloseStarted = () => this.closeStarted.resolve();
    const waitForClose = () => this.closeAllowed.promise;
    return new (class extends TestAgentSession {
      override async close(): Promise<void> {
        signalCloseStarted();
        await waitForClose();
      }
    })(config);
  }

  waitForCreationToStart(): Promise<void> {
    return this.creationStarted.promise;
  }

  finishCreating(): void {
    this.creationAllowed.resolve();
  }

  waitForCloseToStart(): Promise<void> {
    return this.closeStarted.promise;
  }

  finishClosing(): void {
    this.closeAllowed.resolve();
  }
}

class HeldReloadCloseClient extends TestAgentClient {
  private readonly closeStarted = deferred<void>();
  private readonly closeAllowed = deferred<void>();
  originalSessionClosed = false;
  replacementSessionClosed = false;

  override async createSession(config: AgentSessionConfig): Promise<AgentSession> {
    const signalCloseStarted = () => this.closeStarted.resolve();
    const waitForClose = () => this.closeAllowed.promise;
    const recordOriginalClosed = () => {
      this.originalSessionClosed = true;
    };
    return new (class extends TestAgentSession {
      override async close(): Promise<void> {
        signalCloseStarted();
        await waitForClose();
        recordOriginalClosed();
      }
    })(config);
  }

  override async resumeSession(
    _handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
  ): Promise<AgentSession> {
    const recordReplacementClosed = () => {
      this.replacementSessionClosed = true;
    };
    return new (class extends TestAgentSession {
      override async close(): Promise<void> {
        recordReplacementClosed();
      }
    })({ provider: "codex", cwd: config?.cwd ?? process.cwd() });
  }

  waitForCloseToStart(): Promise<void> {
    return this.closeStarted.promise;
  }

  finishClosing(): void {
    this.closeAllowed.resolve();
  }
}

class NativeArchiveRecordingClient extends TestAgentClient {
  readonly archivedHandles: AgentPersistenceHandle[] = [];
  readonly unarchivedHandles: AgentPersistenceHandle[] = [];
  readArchivedAtDuringUnarchive: (() => Promise<string | null | undefined>) | null = null;
  archivedAtDuringUnarchive: string | null | undefined;
  unarchiveFailure: Error | null = null;

  async archiveNativeSession(handle: AgentPersistenceHandle): Promise<void> {
    this.archivedHandles.push(handle);
  }

  async unarchiveNativeSession(handle: AgentPersistenceHandle): Promise<void> {
    this.unarchivedHandles.push(handle);
    if (this.readArchivedAtDuringUnarchive) {
      this.archivedAtDuringUnarchive = await this.readArchivedAtDuringUnarchive();
    }
    if (this.unarchiveFailure) {
      throw this.unarchiveFailure;
    }
  }
}

class EnvProbeAgentClient extends TestAgentClient {
  probe: Promise<{ probe: string | null; agentId: string | null }> | null = null;

  override async createSession(
    config: AgentSessionConfig,
    launchContext?: AgentLaunchContext,
  ): Promise<AgentSession> {
    const script = `
      process.stdout.write(JSON.stringify({
        probe: process.env.CHUNK14_PROBE ?? null,
        agentId: process.env.PASEO_AGENT_ID ?? null
      }));
    `;
    const child = spawn(process.execPath, ["-e", script], {
      cwd: config.cwd,
      env: { ...process.env, ...launchContext?.env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    this.probe = new Promise((resolve, reject) => {
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code !== 0) {
          reject(new Error(`env probe exited ${code}: ${stderr}`));
          return;
        }
        resolve(JSON.parse(stdout) as { probe: string | null; agentId: string | null });
      });
    });
    return new TestAgentSession(config);
  }
}

class TestAgentSession implements AgentSession {
  readonly provider: AgentProvider = "codex";
  readonly capabilities: AgentSession["capabilities"] = TEST_CAPABILITIES;
  readonly id: string = randomUUID();
  private runtimeModel: string | null = null;
  private subscribers = new Set<(event: AgentStreamEvent) => void>();
  protected turnIdCounter = 0;
  protected interrupted = false;

  constructor(private readonly config: AgentSessionConfig) {}

  async run(): Promise<AgentRunResult> {
    return { sessionId: this.id ?? this.config.provider, finalText: "", timeline: [] };
  }

  async startTurn(
    _prompt?: AgentPromptInput,
    _options?: AgentRunOptions,
  ): Promise<{ turnId: string }> {
    this.interrupted = false;
    const turnId = `turn-${++this.turnIdCounter}`;
    // Use setTimeout so events arrive after the caller sets up the foreground waiter
    setTimeout(() => {
      this.pushEvent({ type: "turn_started", provider: this.provider, turnId });
      this.pushEvent({ type: "turn_completed", provider: this.provider, turnId });
      this.runtimeModel = "gpt-5.2-codex";
    }, 0);
    return { turnId };
  }

  subscribe(callback: (event: AgentStreamEvent) => void): () => void {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  pushEvent(event: AgentStreamEvent): void {
    for (const cb of this.subscribers) {
      try {
        cb(event);
      } catch {
        // error isolation per design
      }
    }
  }

  async *streamHistory(): AsyncGenerator<AgentStreamEvent> {}

  async getRuntimeInfo(): ReturnType<AgentSession["getRuntimeInfo"]> {
    return {
      provider: this.provider,
      sessionId: this.id,
      model: this.runtimeModel ?? this.config.model ?? null,
      modeId: this.config.modeId ?? null,
    };
  }

  async getAvailableModes(): ReturnType<AgentSession["getAvailableModes"]> {
    return [];
  }

  async getCurrentMode(): ReturnType<AgentSession["getCurrentMode"]> {
    return null;
  }

  async setMode(): Promise<void> {}

  getPendingPermissions(): ReturnType<AgentSession["getPendingPermissions"]> {
    return [];
  }

  async respondToPermission(): Promise<void> {}

  describePersistence(): ReturnType<AgentSession["describePersistence"]> {
    return { provider: this.provider, sessionId: this.id };
  }

  async interrupt(): Promise<void> {
    this.interrupted = true;
  }

  async close(): Promise<void> {}
}

class ResumeTrackingTestAgentClient extends TestAgentClient {
  private readonly retryStarted = deferred<void>();

  override async resumeSession(
    _handle: AgentPersistenceHandle,
    config?: Partial<AgentSessionConfig>,
  ): Promise<AgentSession> {
    this.resumeOverrides.push(config);
    const signalRetryStarted = () => this.retryStarted.resolve();
    return new (class extends TestAgentSession {
      override async startTurn(): Promise<{ turnId: string }> {
        signalRetryStarted();
        return await super.startTurn();
      }
    })({
      provider: this.provider,
      cwd: config?.cwd ?? process.cwd(),
      daemonAppendSystemPrompt: config?.daemonAppendSystemPrompt,
    });
  }

  waitForRetryStart(): Promise<void> {
    return this.retryStarted.promise;
  }
}

class McpCapableTestAgentSession extends TestAgentSession {
  override readonly capabilities = { ...TEST_CAPABILITIES, supportsMcpServers: true };
}

class CloseRecordingTestAgentSession extends TestAgentSession {
  closed = false;

  override async close(): Promise<void> {
    this.closed = true;
  }
}

class SteeringTestSession extends TestAgentSession {
  interruptCount = 0;
  startCount = 0;
  steerCount = 0;
  steerResult: "accepted" | "unavailable" | Error = "accepted";
  startPrompts: AgentPromptInput[] = [];
  stageImages = false;
  imageFileCapabilities: AgentImageInputFiles[] = [];

  override async startTurn(
    prompt: AgentPromptInput,
    options?: AgentRunOptions,
  ): Promise<{ turnId: string }> {
    this.stageImageInputs(prompt, options);
    this.startPrompts.push(prompt);
    const turnId = `active-turn-${++this.startCount}`;
    options?.imageInputFiles?.finalWrite?.write(turnId, () => undefined);
    options?.imageInputFiles?.finalWrite?.acknowledge();
    setTimeout(() => this.pushEvent({ type: "turn_started", provider: this.provider, turnId }), 0);
    return { turnId };
  }

  override async interrupt(): Promise<void> {
    this.interruptCount += 1;
    this.pushEvent({
      type: "turn_canceled",
      reason: "interrupted",
      provider: this.provider,
      turnId: `active-turn-${this.startCount}`,
    });
  }

  async steerActiveTurn(
    prompt: AgentPromptInput,
    options: import("./agent-sdk-types.js").SteerActiveTurnOptions,
  ): Promise<import("./agent-sdk-types.js").SteerResult> {
    this.stageImageInputs(prompt, options);
    this.steerCount += 1;
    if (options.expectedTurnId !== `active-turn-${this.startCount}`) {
      return { status: "unavailable" };
    }
    if (this.steerResult instanceof Error) throw this.steerResult;
    if (this.steerResult === "unavailable") return { status: "unavailable" };
    options.imageInputFiles?.finalWrite?.write(options.expectedTurnId, () => undefined);
    options.imageInputFiles?.finalWrite?.acknowledge();
    this.pushEvent({
      type: "timeline",
      provider: this.provider,
      item: {
        type: "user_message",
        text: typeof prompt === "string" ? prompt : "structured",
        clientMessageId: options.clientMessageId,
        messageId: `provider-${options.clientMessageId}`,
      },
    });
    return { status: "accepted" };
  }

  private stageImageInputs(prompt: AgentPromptInput, options?: AgentRunOptions): void {
    if (!this.stageImages || typeof prompt === "string") return;
    for (const block of prompt) {
      if (block.type !== "image") continue;
      if (!options?.imageInputFiles) throw new Error("Expected owned input files");
      this.imageFileCapabilities.push(options.imageInputFiles);
      options.imageInputFiles.materialize(block);
      options.imageInputFiles.assertActive();
    }
  }
}

class UnsupportedSteeringSession extends TestAgentSession {
  interruptCount = 0;
  startCount = 0;

  override async startTurn(): Promise<{ turnId: string }> {
    const turnId = `unsupported-turn-${++this.startCount}`;
    setTimeout(() => this.pushEvent({ type: "turn_started", provider: this.provider, turnId }), 0);
    return { turnId };
  }

  override async interrupt(): Promise<void> {
    this.interruptCount += 1;
    this.pushEvent({
      type: "turn_canceled",
      reason: "interrupted",
      provider: this.provider,
      turnId: `unsupported-turn-${this.startCount}`,
    });
  }
}

async function startAndSteerThroughManager(
  session: AgentSession,
  behavior: "steer" | "interrupt" = "steer",
): Promise<{ manager: AgentManager; agentId: string; workdir: string }> {
  const workdir = mkdtempSync(join(tmpdir(), "agent-manager-steer-dispatch-"));
  const client = new (class extends TestAgentClient {
    override async createSession(): Promise<AgentSession> {
      return session;
    }
  })();
  const manager = new AgentManager({ clients: { codex: client }, logger });
  const agent = await manager.createAgent({ provider: "codex", cwd: workdir }, undefined, {
    workspaceId: undefined,
  });
  const run = manager.streamAgent(agent.id, "initial");
  void (async () => {
    for await (const _event of run) {
    }
  })();
  await manager.waitForAgentRunStart(agent.id);
  await startAgentRun(manager, agent.id, "replacement", logger, {
    replaceRunning: true,
    activeTurnBehavior: behavior,
    runOptions: { clientMessageId: "replacement-client" },
  });
  return { manager, agentId: agent.id, workdir };
}
