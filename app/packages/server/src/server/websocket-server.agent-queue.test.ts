// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Server as HTTPServer } from "http";
import type pino from "pino";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AgentManager } from "./agent/agent-manager.js";
import type { AgentStorage } from "./agent/agent-storage.js";
import type { CheckoutDiffManager } from "./checkout-diff-manager.js";
import type { DaemonConfigStore } from "./daemon-config-store.js";
import type { DownloadTokenStore } from "./file-download/token-store.js";
import type { ScheduleService } from "./schedule/service.js";
import type { createAgentQueueBackend } from "./session/agent-queue-source.js";
import { asInternals, createStub } from "./test-utils/class-mocks.js";
import {
  createProviderSnapshotManagerStub,
  createTestProjectConfigResources,
} from "./test-utils/session-stubs.js";
import { createWorkspaceRuntimeStore } from "./workspace-runtime-store/index.js";
import type { WorkspaceAutoName } from "./workspace-auto-name.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const queueBackends = vi.hoisted(() => [] as Array<Parameters<typeof createAgentQueueBackend>[0]>);

vi.mock("ws", () => ({
  WebSocketServer: class {
    on() {
      return this;
    }
    close() {}
  },
}));

vi.mock("./session/agent-queue-source.js", async (importOriginal) => {
  const real = await importOriginal<typeof import("./session/agent-queue-source.js")>();
  return {
    ...real,
    createAgentQueueBackend: (options: Parameters<typeof createAgentQueueBackend>[0]) => {
      queueBackends.push(options);
      return real.createAgentQueueBackend(options);
    },
  };
});

import { VoiceAssistantWebSocketServer } from "./websocket-server.js";

let paseoHome: string;
beforeEach(async () => {
  paseoHome = await createTempDir("amble-queue-backend-", { cleanup: "manual" });
  queueBackends.length = 0;
});
afterEach(async () => {
  await removeTempDir(paseoHome);
});

function createLogger() {
  const logger = {
    child: vi.fn(() => logger),
    trace: vi.fn(),
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  return logger;
}

function createServer() {
  const agentManager = {
    subscribe: vi.fn(() => () => {}),
    onStop: () => () => {},
    setQueuedFollowUpHook: vi.fn(),
    setAgentAttentionCallback: vi.fn(),
    getMetricsSnapshot: vi.fn(() => ({
      total: 0,
      byLifecycle: {},
      withActiveForegroundTurn: 0,
      timelineStats: { totalItems: 0, maxItemsPerAgent: 0 },
    })),
  };
  const daemonConfigStore = { onApply: vi.fn(() => () => {}), onChange: vi.fn(() => () => {}) };
  const createWorkspaceAutoNameStub = () =>
    createStub<WorkspaceAutoName>({
      scheduleForWorktree: () => {},
      scheduleForDirectory: () => {},
    });
  const server = new VoiceAssistantWebSocketServer(
    createStub<HTTPServer>({}),
    createStub<pino.Logger>(createLogger()),
    "srv-test",
    createStub<AgentManager>(agentManager),
    createStub<AgentStorage>({ onRecordChange: () => () => {} }),
    createStub<DownloadTokenStore>({}),
    paseoHome,
    createStub<DaemonConfigStore>(daemonConfigStore),
    null,
    { allowedOrigins: new Set(), ...createTestProjectConfigResources() },
    createWorkspaceAutoNameStub(),
    createWorkspaceRuntimeStore(),
    undefined,
    undefined,
    undefined,
    undefined,
    "1.2.3-test",
    undefined,
    undefined,
    undefined,
    createStub<ScheduleService>({ scheduledPushTargetForAgent: () => null }),
    createStub<CheckoutDiffManager>({
      subscribe: vi.fn(),
      scheduleRefreshForCwd: vi.fn(),
      getMetrics: vi.fn(() => ({
        checkoutDiffTargetCount: 0,
        checkoutDiffSubscriptionCount: 0,
        checkoutDiffWatcherCount: 0,
        checkoutDiffFallbackRefreshTargetCount: 0,
      })),
      dispose: vi.fn(),
    }),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    createProviderSnapshotManagerStub().manager,
  );

  return server;
}

interface Internals {
  queuedDetails: {
    record(agentId: string, messageId: string, sender: { deviceName: string }): Promise<void>;
  };
}

it("keeps the queue backend that says which device a queued row came from", async () => {
  const server = createServer();
  await asInternals<Internals>(server).queuedDetails.record("agent", "message", {
    deviceName: "Pixel",
  });

  expect(queueBackends).toHaveLength(1);
  await expect(queueBackends[0]!.describe?.("agent", "message")).resolves.toEqual({
    deviceName: "Pixel",
  });
});
