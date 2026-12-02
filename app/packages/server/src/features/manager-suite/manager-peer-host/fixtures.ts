/** Receiving integration fixture. Only the SDK provider boundary is deterministic; no live provider runs. */
import { OWNER_LAN_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { AMBLE_MCP_SERVER_NAME } from "@getpaseo/protocol/tool-name-normalization";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { onTestFinished } from "vitest";
import { WebSocketServer } from "ws";
import {
  deriveSharedKey,
  exportPublicKey,
  generateKeyPair,
  importPublicKey,
} from "@getpaseo/relay/e2ee";
import type {
  ManagerInput,
  ManagerSnapshot,
  ManagerTask,
  ManagerProposalEdit,
  ManagerSelectedSource,
} from "@getpaseo/protocol/manager";
import type {
  ManagerPeerManagementInput,
  ManagerPeerRoute,
} from "@getpaseo/protocol/manager-peer-management";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { createAgentDurableTimelineStore } from "../../../server/agent/agent-durable-timeline-store.js";
import type {
  AgentClient,
  AgentPromptInput,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
  ProviderSnapshotEntry,
} from "../../../server/agent/agent-sdk-types.js";
import {
  createAgentCommand,
  stageQueuedAgentCommand,
} from "../../../server/agent/create-agent/index.js";
import {
  FileBackedProjectRegistry,
  FileBackedWorkspaceRegistry,
} from "../../../server/workspace-registry.js";
import { createTaskQueueRuntime } from "../../../server/agent/multitask-team/index.js";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import {
  createLocalManagerHost,
  createManagerOutcomeCheck,
  captureManagerAuthority,
  createManagerAdaptation,
  assertManagerResourceCurrent,
  type ManagerRequestContext,
} from "../manager-host/index.js";
import {
  RemoteOwnerAdmission,
  attachOwnerLanChannel,
} from "../../remote-routes/remote-access/index.js";
import { PairingSnapshot } from "../../pairing/client-identity/index.js";
import { createManagerPeerAssembly, deferManagerPeers } from "./index.js";

const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: true,
  supportsMcpServers: true,
  supportsManagerCoordinator: true,
  supportsReasoningStream: false,
  supportsToolInvocations: true,
};
export const receivingResource = {
  provider: "claude",
  model: "receiving-fixture",
  modeId: "default",
};
export const receivingReport = "Year 2024: 210\nYear 2025: 320\n";
export const receivingRepairPrompt = "Apply a within-approved repair for the saved year report.";
export type ReceivingFailureCase =
  | "failed-continue"
  | "failed-block"
  | "unresolved-terminal"
  | "cancelled-turn";
interface ReceivingExecutionScenario {
  failureCase?: ReceivingFailureCase;
  repair?: boolean;
  observeSdk?: (observation: ReceivingSdkObservation) => void;
  boundaries?: ReceivingBoundaryCollector;
  awaitFailure(): Promise<void>;
  awaitRepairWrite(): Promise<void>;
  repairTurn(): Promise<void>;
}
interface ReceivingBoundaryDetails {
  hostId?: string;
  agentId?: string;
  sessionId?: string;
  requestId?: string;
  taskId?: string;
  proposalRevision?: number;
  action?: string;
  operation?: string;
  resultState?: string;
  evidenceKind?: string;
  replyType?: string;
  bytes?: number;
  queueStage?: string;
  revision?: number;
  resultRevision?: number;
  generation?: number;
  state?: string;
  reviewAttemptId?: string;
  failureCode?: string;
  failureInvocationId?: number;
  callId?: number;
  elapsedMs?: number;
  errors?: ReturnType<typeof receivingBoundaryErrors>;
  callsiteFrames?: string[];
}

export function receivingBoundaryFrames(value: string): string[] {
  const root = path.resolve(".").replaceAll("\\", "/");
  return value
    .split("\n")
    .filter((line) => /^\s*at /.test(line))
    .map((line) => line.replaceAll("\\", "/"))
    .filter((line) => line.toLowerCase().includes(root.toLowerCase() + "/"))
    .map((line) => {
      const at = line.toLowerCase().indexOf(root.toLowerCase() + "/");
      return (line.slice(0, at) + line.slice(at + root.length + 1)).trim().slice(0, 300);
    })
    .slice(0, 16);
}

export function receivingBoundaryErrors(original: unknown) {
  const result: Array<{ name: string; className?: string; code?: string; frames: string[] }> = [];
  const seen = new Set<unknown>();
  let value = original;
  let remaining = 16;
  while (value instanceof Error && result.length < 3 && !seen.has(value)) {
    seen.add(value);
    const frames = receivingBoundaryFrames(value.stack ?? "").slice(0, remaining);
    remaining -= frames.length;
    result.push({
      name: value.name.slice(0, 64),
      className: value.constructor.name.slice(0, 64),
      code: "code" in value && typeof value.code === "string" ? value.code.slice(0, 64) : undefined,
      frames,
    });
    value = value.cause;
  }
  if (!result.length) result.push({ name: typeof original, frames: [] });
  return result;
}

function createReceivingBoundaryCollector() {
  const started = performance.now();
  const trace = {
    entries: [] as Array<
      ReceivingBoundaryDetails & { sequence: number; atMs: number; port: string; stage: string }
    >,
    total: 0,
    dropped: 0,
    truncated: false,
  };
  let requestId: string | undefined;
  let reviewerAgentId: string | undefined;
  const selectedStatusRequests = new Set<string>();
  const statusSelection = { registered: 0, duplicates: 0, overflow: 0 };
  const record = (
    port: string,
    stage: string,
    details: ReceivingBoundaryDetails = {},
    force = false,
  ) => {
    if (!requestId && !force) return undefined;
    const sequence = ++trace.total;
    if (trace.entries.length < 128)
      trace.entries.push({ sequence, atMs: performance.now() - started, port, stage, ...details });
    else {
      trace.dropped++;
      trace.truncated = true;
    }
    return sequence;
  };
  return {
    trace,
    statusSelection,
    record,
    selectStatusRequest(actualRequestId: string) {
      if (selectedStatusRequests.has(actualRequestId)) {
        statusSelection.duplicates++;
        return () => {};
      }
      if (selectedStatusRequests.size >= 16) {
        statusSelection.overflow++;
        return undefined;
      }
      statusSelection.registered++;
      selectedStatusRequests.add(actualRequestId);
      return () => {
        selectedStatusRequests.delete(actualRequestId);
      };
    },
    clearStatusRequests() {
      selectedStatusRequests.clear();
    },
    openReview(actualRequestId: string) {
      if (requestId !== actualRequestId) reviewerAgentId = undefined;
      requestId = actualRequestId;
    },
    markReviewer(actualAgentId: string) {
      reviewerAgentId = actualAgentId;
    },
    acceptsRequest(actualRequestId: string) {
      return requestId === actualRequestId || selectedStatusRequests.has(actualRequestId);
    },
    acceptsAgent(hostId: string, agentId: string) {
      return (
        !!requestId && hostId === "target" && (!reviewerAgentId || reviewerAgentId === agentId)
      );
    },
    enter(port: string, details: ReceivingBoundaryDetails = {}, force = false) {
      const selected =
        force || (details.requestId !== undefined && selectedStatusRequests.has(details.requestId));
      return {
        callId: record(port, "enter", details, selected),
        started: performance.now(),
        force: selected,
      };
    },
    settle(
      port: string,
      stage: string,
      call: { callId?: number; started: number; force: boolean },
      details: ReceivingBoundaryDetails = {},
    ) {
      if (call.callId === undefined) return;
      record(
        port,
        stage,
        { ...details, callId: call.callId, elapsedMs: performance.now() - call.started },
        call.force,
      );
    },
  };
}
export type ReceivingBoundaryCollector = ReturnType<typeof createReceivingBoundaryCollector>;

function observeReceivingReplySend(
  socket: Parameters<Parameters<typeof attachOwnerLanChannel>[2]>[0],
  collector: ReceivingBoundaryCollector,
) {
  const original = socket.send;
  socket.send = function (this: typeof socket, ...args) {
    let metadata: ReceivingBoundaryDetails | undefined;
    if (typeof args[0] === "string") {
      try {
        const reply = JSON.parse(args[0]);
        if (
          reply.type === "lyre.manager-peer.result" &&
          collector.acceptsRequest(reply.result.requestId)
        )
          metadata = {
            replyType: reply.type,
            requestId: reply.result.requestId,
            operation: reply.result.operation,
            resultState: reply.result.state,
            bytes: Buffer.byteLength(args[0]),
          };
      } catch {
        /* Observation never changes the actual send/parse owner. */
      }
    }
    const call = metadata ? collector.enter("Target.encryptedSocket.send", metadata) : undefined;
    try {
      const actual = Reflect.apply(original, this, args) as ReturnType<typeof original>;
      if (call && actual)
        void actual.then(
          () => collector.settle("Target.encryptedSocket.send", "return", call),
          (error) =>
            collector.settle("Target.encryptedSocket.send", "throw", call, {
              errors: receivingBoundaryErrors(error),
            }),
        );
      else if (call) collector.settle("Target.encryptedSocket.send", "return", call);
      // Return the SAME native Promise/value, not an observation Promise.
      return actual;
    } catch (error) {
      if (call)
        collector.settle("Target.encryptedSocket.send", "throw", call, {
          errors: receivingBoundaryErrors(error),
        });
      throw error;
    }
  };
  return () => {
    socket.send = original;
  };
}

function observeReceivingQueueStages(
  logger: ReturnType<typeof createTestLogger>,
  hostId: string,
  boundaries: ReceivingBoundaryCollector | undefined,
  cleanup: Array<() => void>,
) {
  if (!boundaries) return;
  const debug = logger.debug;
  logger.debug = function (...args: unknown[]) {
    const entry = args[0];
    if (
      entry &&
      typeof entry === "object" &&
      "agentId" in entry &&
      "stage" in entry &&
      typeof entry.agentId === "string" &&
      typeof entry.stage === "string" &&
      boundaries.acceptsAgent(hostId, entry.agentId)
    )
      boundaries.record("Target.Queue.prepare", "checkpoint", {
        agentId: entry.agentId,
        queueStage: entry.stage,
      });
    return Reflect.apply(debug, logger, args);
  };
  cleanup.push(() => {
    logger.debug = debug;
  });
}
interface ReceivingCall {
  sessionId: string;
  turnId: string;
  prompt: string;
  coordinator: boolean;
}
interface ReceivingSdkObservation {
  hostId: string;
  sessionId: string;
  turnId?: string;
  stage: string;
  eventType?: AgentStreamEvent["type"];
  listenerCount?: number;
  deliveredCount?: number;
  pendingCount?: number;
  closed: boolean;
  activeMatch: boolean;
  inputDigest?: string;
  error?: { name: string; code?: string; frames: string[] };
}

function receivingSdkError(error: unknown): ReceivingSdkObservation["error"] {
  if (!(error instanceof Error)) return { name: typeof error, frames: [] };
  return {
    name: error.name.slice(0, 64),
    code: "code" in error && typeof error.code === "string" ? error.code.slice(0, 64) : undefined,
    // The message and JSON parser's echoed input are not diagnostic metadata.
    frames: (error.stack ?? "")
      .split("\n")
      .filter((line) => /^\s*at /.test(line))
      .slice(0, 8)
      .map((line) => line.trim().slice(0, 300)),
  };
}

function createReceivingSdkCollector() {
  const observation = {
    entries: [] as ReceivingSdkObservation[],
    total: 0,
    dropped: 0,
    truncated: false,
  };
  return {
    observation,
    record(entry: ReceivingSdkObservation) {
      observation.total += 1;
      if (observation.entries.length < 128) observation.entries.push(entry);
      else {
        observation.dropped += 1;
        observation.truncated = true;
      }
    },
  };
}
const limits = { maxConcurrentWorkers: 2, runningSeconds: null, reportedCostUsd: null };
const textPrompt = (prompt: AgentPromptInput) =>
  typeof prompt === "string"
    ? prompt
    : prompt
        .filter((item) => item.type === "text")
        .map((item) => item.text)
        .join("\n");
function hasInspectedValue(inspection: {
  outputs: Array<{ passages: Array<{ text: string }> }>;
}): boolean {
  return inspection.outputs.some((output) =>
    output.passages.some((item) => item.text.includes("320")),
  );
}

function receivingReviewReply(text: string, repair: boolean): string {
  const context = JSON.parse(text.split("REFERENCE DATA:\n")[1]!.split("\n\nTask contract:")[0]!);
  const passages = context.inspection.outputs
    .flatMap((output: { passages: Array<{ text: string }> }) => output.passages)
    .map((item: { text: string }) => item.text)
    .join("\n");
  const complete = passages.includes("210") && passages.includes("320");
  if (!complete && !repair) throw new Error("Actual review content is absent");
  return JSON.stringify({
    ...context.request,
    verdict: complete ? "passed" : "needs_rework",
    summary: complete
      ? "Stored report values match the selected evidence."
      : "The saved report omits the approved 2025 value.",
  });
}

async function disposeReceivingSteps(steps: Array<() => void | Promise<void>>): Promise<void> {
  const failures: unknown[] = [];
  for (const dispose of steps) {
    try {
      await dispose();
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length) throw new AggregateError(failures, "Actual receiving disposal failed");
}

function deterministicClient(
  hostId: string,
  calls: ReceivingCall[],
  awaitWork: (filename: string) => Promise<void>,
  observeWork: (filename: string, phase: "started" | "completed") => void,
  awaitOutcome: () => Promise<void>,
  scenario?: ReceivingExecutionScenario,
  provider = "claude",
): AgentClient {
  const sessions = new Map<string, AgentSession>();
  let reportWrites = 0;
  const create = (
    config: AgentSessionConfig,
    id = `${hostId}-native-${randomUUID()}`,
  ): AgentSession => {
    if (
      config.managerCoordinator &&
      (config.provider !== provider ||
        (config.modeId !== undefined && config.modeId !== "default") ||
        config.toolPolicy ||
        JSON.stringify(Object.keys(config.mcpServers ?? {})) !==
          JSON.stringify([AMBLE_MCP_SERVER_NAME]))
    )
      throw new Error("Actual strict Manager launch profile is absent");
    const listeners = new Set<(event: AgentStreamEvent) => void>();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const pending = new Set<Promise<void>>();
    let closed = false;
    let activeTurnId: string | undefined;
    const observeSdk = scenario?.observeSdk;
    const observe = (stage: string, details: Partial<ReceivingSdkObservation> = {}) => {
      if (!observeSdk) return;
      const turnId = details.turnId ?? activeTurnId;
      observeSdk({
        hostId,
        sessionId: id,
        turnId,
        stage,
        closed,
        activeMatch: turnId !== undefined && activeTurnId === turnId,
        ...details,
      });
    };
    const observeError = (
      stage: string,
      details: Partial<ReceivingSdkObservation>,
      error: unknown,
    ) => {
      if (!observeSdk) return;
      observe(stage, { ...details, error: receivingSdkError(error) });
    };
    const emit = (event: AgentStreamEvent) => {
      const turnId = "turnId" in event ? event.turnId : undefined;
      const metadata = { turnId, eventType: event.type, listenerCount: listeners.size };
      observe("emit.enter", metadata);
      let deliveredCount = 0;
      if (!closed)
        for (const listener of listeners) {
          try {
            listener(event);
            deliveredCount += 1;
          } catch (error) {
            observeError("emit.listener.throw", { ...metadata, deliveredCount }, error);
            throw error;
          }
        }
      observe("emit.return", { ...metadata, deliveredCount });
    };
    const writeReport = async (text: string, turnId: string): Promise<string | undefined> => {
      const filename = text
        .split("\n\nTask contract:")[0]!
        .match(/Save (report|a1|b1|a2)\.txt containing/)?.[1];
      if (!filename) throw new Error("Writer received no supported approved fixture output");
      const output = `${filename}.txt`;
      observeWork(output, "started");
      observe("writer.awaitWork.enter", { turnId });
      await awaitWork(output);
      observe("writer.awaitWork.return", { turnId });
      if (scenario?.repair && output === "report.txt" && reportWrites > 0) {
        observe("writer.awaitRepairWrite.enter", { turnId });
        await scenario.awaitRepairWrite();
        observe("writer.awaitRepairWrite.return", { turnId });
      }
      if (closed || activeTurnId !== turnId) return;
      if (!text.includes("Year 2024: 210") || !text.includes("Year 2025: 320"))
        throw new Error("Writer did not receive the approved values");
      const report =
        scenario?.repair && output === "report.txt" && reportWrites++ === 0
          ? "Year 2024: 210\n"
          : receivingReport;
      observe("writer.writeFile.enter", { turnId });
      await writeFile(path.join(config.cwd, output), report);
      observe("writer.writeFile.return", { turnId });
      observeWork(output, "completed");
      return `Saved the actual ${output} with the approved year values.`;
    };
    const session: AgentSession = {
      id,
      provider,
      capabilities,
      async run() {
        throw new Error("Receiving fixture requires the actual streaming turn owner");
      },
      async startTurn(prompt) {
        const turnId = `${id}-turn-${randomUUID()}`;
        activeTurnId = turnId;
        const text = textPrompt(prompt);
        observe("startTurn.enter", {
          turnId,
          inputDigest: observeSdk ? createHash("sha256").update(text).digest("hex") : undefined,
        });
        calls.push({
          sessionId: id,
          turnId,
          prompt: text,
          coordinator: config.managerCoordinator === true,
        });
        const timer = setTimeout(() => {
          timers.delete(timer);
          observe("timer.enter", { turnId });
          const operation = (async () => {
            emit({ type: "turn_started", provider, turnId });
            let answer: string;
            if (
              scenario?.failureCase &&
              text.startsWith("Collect A1 approved year prerequisites")
            ) {
              observe("branch.prerequisite", { turnId });
              observe("prerequisite.awaitWork.enter", { turnId });
              await awaitWork("a1-prerequisite");
              observe("prerequisite.awaitWork.return", { turnId });
              observe("prerequisite.awaitFailure.enter", { turnId });
              await scenario.awaitFailure();
              observe("prerequisite.awaitFailure.return", { turnId });
              if (closed || activeTurnId !== turnId) return;
              emit({
                type: "turn_failed",
                provider,
                turnId,
                error: "Receiving certified native failure",
              });
              activeTurnId = undefined;
              return;
            } else if (scenario?.repair && text === receivingRepairPrompt) {
              observe("branch.repair", { turnId });
              observe("repair.repairTurn.enter", { turnId });
              await scenario.repairTurn();
              observe("repair.repairTurn.return", { turnId });
              answer = "Submitted the actual within-approved repair through Manager tools.";
            } else if (text.includes("REFERENCE DATA:\n")) {
              observe("branch.review", { turnId });
              observe("reviewReply.enter", { turnId });
              try {
                answer = receivingReviewReply(text, scenario?.repair === true);
              } catch (error) {
                observeError("reviewReply.throw", { turnId }, error);
                throw error;
              }
              observe("reviewReply.return", { turnId });
            } else if (text.startsWith("Check whether this reviewed result")) {
              observe("branch.outcome", { turnId });
              observe("outcome.awaitOutcome.enter", { turnId });
              await awaitOutcome();
              observe("outcome.awaitOutcome.return", { turnId });
              if (closed || activeTurnId !== turnId) return;
              const context = JSON.parse(text.slice(text.lastIndexOf("\n") + 1));
              if (!hasInspectedValue(context.inspection))
                throw new Error("Actual Manager outcome content is absent");
              answer = JSON.stringify({
                ...context.exampleResponse,
                meetsOutcome: true,
                summary: "The actual stored report meets the approved outcome.",
              });
            } else {
              observe("branch.writer", { turnId });
              observe("writer.writeReport.enter", { turnId });
              const saved = await writeReport(text, turnId);
              observe("writer.writeReport.return", { turnId });
              if (saved === undefined) return;
              answer = saved;
            }
            emit({
              type: "timeline",
              provider,
              turnId,
              item: { type: "assistant_message", text: answer },
            });
            emit({ type: "turn_completed", provider, turnId });
            activeTurnId = undefined;
          })();
          pending.add(operation);
          void operation
            .catch((error) => {
              observeError("operation.catch", { turnId }, error);
              emit({ type: "turn_failed", provider, turnId, error: String(error) });
              observe("operation.catch.return", { turnId });
            })
            .finally(() => {
              observe("operation.finally.enter", { turnId, pendingCount: pending.size });
              const removed = pending.delete(operation);
              observe("operation.finally.return", { turnId, pendingCount: pending.size });
              return removed;
            });
        }, 0);
        timers.add(timer);
        observe("startTurn.return", { turnId });
        return { turnId };
      },
      subscribe(listener) {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      async *streamHistory() {},
      async getRuntimeInfo() {
        return { provider, sessionId: id, model: config.model };
      },
      async getAvailableModes() {
        return [{ id: "default", label: "Default" }];
      },
      async getCurrentMode() {
        return config.modeId ?? "default";
      },
      async setMode() {},
      getPendingPermissions() {
        return [];
      },
      async respondToPermission() {},
      describePersistence() {
        return { provider, sessionId: id };
      },
      async interrupt() {
        if (activeTurnId)
          emit({
            type: "turn_canceled",
            provider,
            turnId: activeTurnId,
            reason: "Receiving fixture disposed",
          });
        activeTurnId = undefined;
        closed = true;
        for (const timer of timers) clearTimeout(timer);
        timers.clear();
      },
      async close() {
        await session.interrupt();
        await Promise.allSettled(pending);
        listeners.clear();
      },
    };
    sessions.set(id, session);
    return session;
  };
  return {
    provider,
    capabilities,
    async isAvailable() {
      return true;
    },
    async createSession(config) {
      const collector = scenario?.boundaries;
      const call = collector?.enter(`${hostId}.SDK.createSession`, { hostId });
      try {
        const actual = create(config);
        if (call)
          collector!.settle(`${hostId}.SDK.createSession`, "return", call, {
            sessionId: actual.id ?? undefined,
          });
        return actual;
      } catch (error) {
        if (call)
          collector!.settle(`${hostId}.SDK.createSession`, "throw", call, {
            errors: receivingBoundaryErrors(error),
          });
        throw error;
      }
    },
    async resumeSession(handle) {
      const collector = scenario?.boundaries;
      const call = collector?.enter(`${hostId}.SDK.resumeSession`, {
        hostId,
        sessionId: handle.sessionId ?? undefined,
      });
      const session = sessions.get(handle.sessionId ?? "");
      if (!session) {
        const error = new Error("Receiving fixture cannot resume an unknown native identity");
        if (call)
          collector!.settle(`${hostId}.SDK.resumeSession`, "throw", call, {
            errors: receivingBoundaryErrors(error),
          });
        throw error;
      }
      if (call)
        collector!.settle(`${hostId}.SDK.resumeSession`, "return", call, {
          sessionId: session.id ?? undefined,
        });
      return session;
    },
    async fetchCatalog() {
      return {
        models: [{ provider, id: receivingResource.model, label: "Receiving fixture" }],
        modes: [{ id: "default", label: "Default" }],
      };
    },
  };
}

function receivingStoragePaths(directory: string, canonical: boolean) {
  const agents = path.join(directory, "agents");
  const metadata = canonical ? path.join(agents, ".manager") : directory;
  return {
    agents,
    registry: canonical ? path.join(directory, "projects") : directory,
    timeline: canonical
      ? path.join(agents, ".timeline", "canonical.v1.sqlite")
      : path.join(directory, "timeline.sqlite"),
    queue: canonical
      ? path.join(agents, ".multitask", "task-queue.v1.sqlite")
      : path.join(directory, "queue.json"),
    manager: path.join(metadata, canonical ? "manager.v1.sqlite" : "manager.sqlite"),
    grants: path.join(metadata, canonical ? "peer-grants.v1.sqlite" : "peer-grants.sqlite"),
    links: path.join(metadata, canonical ? "peer-links.v1.sqlite" : "peer-links.sqlite"),
  };
}

function receivingProviderResource(provider = "claude") {
  return { ...receivingResource, provider };
}

export async function createReceivingHost(
  root: string,
  hostId: string,
  awaitWork: (filename: string) => Promise<void>,
  register: (dispose: () => Promise<void>) => void,
  observeWork: (filename: string, phase: "started" | "completed") => void,
  awaitOutcome: () => Promise<void>,
  options: {
    daemonHome?: string;
    provider?: string;
    localOwner?: boolean;
    startQueue?: boolean;
    executionScenario?: ReceivingExecutionScenario;
  } = {},
) {
  const resource = receivingProviderResource(options.provider);
  const providerId = resource.provider;
  const directory = options.daemonHome ?? path.join(root, hostId);
  if (options.daemonHome) {
    const ownedRoot = await realpath(root);
    const home = await realpath(options.daemonHome);
    if (
      path.dirname(ownedRoot) !== (await realpath(os.tmpdir())) ||
      !path.basename(ownedRoot).startsWith("amble-manager-background-") ||
      home !== path.join(ownedRoot, ".amble")
    )
      throw new Error("Unexpected receiving daemon-home target");
  }
  const projectRoot = options.daemonHome
    ? path.join(root, "project")
    : path.join(directory, "project");
  await mkdir(projectRoot, { recursive: true });
  await writeFile(path.join(projectRoot, "selected.md"), receivingReport);
  const logger = createTestLogger();
  const boundaries = options.executionScenario?.boundaries;
  const boundaryCleanup: Array<() => void> = [];
  observeReceivingQueueStages(logger, hostId, boundaries, boundaryCleanup);
  const keys = generateKeyPair(),
    publicPin = exportPublicKey(keys.publicKey);
  const paths = receivingStoragePaths(directory, !!options.daemonHome);
  const projects = new FileBackedProjectRegistry(
    path.join(paths.registry, "projects.json"),
    logger,
  );
  const workspaces = new FileBackedWorkspaceRegistry(
    path.join(paths.registry, "workspaces.json"),
    logger,
  );
  const now = new Date().toISOString(),
    projectId = `${hostId}-project`,
    workspaceId = `${hostId}-workspace`;
  await projects.upsert({
    projectId,
    rootPath: projectRoot,
    kind: "non_git",
    displayName: hostId,
    projectKey: null,
    customName: null,
    customIconRevision: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
  });
  await workspaces.upsert({
    workspaceId,
    projectId,
    cwd: projectRoot,
    kind: "directory",
    metadata: {},
    displayName: hostId,
    title: null,
    branch: null,
    worktreeRoot: null,
    baseBranch: null,
    isPaseoOwnedWorktree: false,
    mainRepoRoot: null,
    createdAt: now,
    updatedAt: now,
    archivedAt: null,
    autoArchivedChangeRequestUrl: null,
    pinnedAt: null,
    background: false,
  });
  const storage = new AgentStorage(paths.agents, logger);
  const durable = createAgentDurableTimelineStore(paths.timeline);
  const calls: ReceivingCall[] = [];
  const client = deterministicClient(
    hostId,
    calls,
    awaitWork,
    observeWork,
    awaitOutcome,
    options.executionScenario,
    providerId,
  );
  const configuredProvider = {
    enabled: true,
    applyToolPolicy: (config: AgentSessionConfig) => config,
  };
  const agents = new AgentManager({
    clients: { [providerId]: client },
    providerDefinitions: { [providerId]: configuredProvider },
    registry: storage,
    durableTimelineStore: durable,
    logger,
  });
  agents.setMcpBaseUrl("http://127.0.0.1:1/internal");
  const principals = new Map([
    [
      `${hostId}-human`,
      { permissions: ["workspace.read", "workspace.write", "workspace.manage", "daemon.manage"] },
    ],
  ]);
  const authority = { principal: (id: string) => principals.get(id) ?? null };
  const queue = createTaskQueueRuntime({
    file: paths.queue,
    agentManager: agents,
    agentStorage: storage,
    projects,
    workspaces,
    logger,
    authority: {
      projects,
      workspaces,
      principal: (id) => principals.get(id) ?? { permissions: [] },
      allowsModel: (provider, model) => provider === providerId && model === resource.model,
      isRemoteProvider: () => false,
    },
    orchestration: () => ({ maxConcurrentWorkers: 2 }),
  });
  if (!queue) {
    durable.close();
    throw new Error("RECEIVING_PREREQUISITE: actual task queue is unavailable");
  }
  let assembly: ReturnType<typeof createManagerPeerAssembly> | undefined;
  let proofDerivationObserver: (() => void) | undefined;
  let host: ReturnType<typeof createLocalManagerHost> | undefined;
  let server: WebSocketServer | undefined;
  let admission: RemoteOwnerAdmission | undefined;
  let snapshot: PairingSnapshot | undefined;
  let disposal: Promise<void> | undefined;
  const close = () =>
    (disposal ??= disposeReceivingSteps([
      () => {
        for (const restore of boundaryCleanup.toReversed()) restore();
      },
      () => queue.stop(),
      () => admission?.close(),
      () => assembly?.close(),
      async () => {
        if (server) {
          for (const socket of server.clients) socket.terminate();
          await new Promise<void>((resolve) => server!.close(() => resolve()));
        }
      },
      () => host?.dispose(),
      () => queue.dispose(),
      async () => {
        agents.prepareForShutdown();
        await disposeReceivingSteps(
          agents.listAgents().map((agent) => () => agents.closeAgent(agent.id)),
        );
      },
      () => agents.flushForShutdown(),
      () => durable.close(),
      () => snapshot?.close(),
    ]));
  register(close);
  let outcome: ReturnType<typeof createManagerOutcomeCheck>;
  const creation: Parameters<typeof createAgentCommand>[0] = {
    agentManager: agents,
    agentStorage: storage,
    logger,
    providerSnapshotManager: {
      async resolveCreateConfig(createInput) {
        return {
          modeId: createInput.requestedMode ?? "default",
          providerOptions: createInput.providerOptions,
        };
      },
    },
  };
  const deferred = deferManagerPeers(() => assembly?.peers);
  let adaptation: Parameters<typeof createLocalManagerHost>[0]["adaptation"];
  if (options.executionScenario?.repair) {
    const catalogue = await client.fetchCatalog({ scope: "global", force: false });
    const available = await client.isAvailable();
    const entry: ProviderSnapshotEntry = {
      provider: client.provider,
      enabled: configuredProvider.enabled,
      status: available ? "ready" : "error",
      models: catalogue.models,
      modes: catalogue.modes,
    };
    const nativeResourcePorts: Parameters<typeof assertManagerResourceCurrent>[0] = {
      entries: () => [{ ...entry, enabled: configuredProvider.enabled }],
      maxConcurrentWorkers: () => 2,
      allowsModel: (provider, model) =>
        provider === client.provider && catalogue.models.some((item) => item.id === model),
      isRemote: (provider) =>
        provider !== client.provider || agents.isRemoteModelProvider(client.provider),
    };
    adaptation = createManagerAdaptation({
      hostId,
      host: () => host!,
      peers: () => deferred,
      assertResource: (selection, captured) =>
        assertManagerResourceCurrent(nativeResourcePorts, selection, captured),
    });
  }
  host = createLocalManagerHost({
    hostId,
    hostName: () => hostId,
    metadataPath: paths.manager,
    authority,
    agents,
    storage,
    projects,
    workspaces,
    queue,
    async stage(input) {
      const record = await stageQueuedAgentCommand(creation, input);
      return { id: record.id, workspaceId: record.workspaceId };
    },
    async createChat() {
      return (await workspaces.get(workspaceId))!;
    },
    async resources(_scope, captured) {
      captured.assertCurrent();
      return { resources: [resource], limits, incomplete: false };
    },
    async authorizeResource(selection, _scope, captured) {
      captured.assertCurrent();
      if (JSON.stringify(selection) !== JSON.stringify(resource))
        throw new Error("MANAGER_PROVIDER_UNSUPPORTED");
    },
    support: () => ({
      coordinatorSupported: true,
      backgroundSupported: true,
      remoteSupported: true,
      supportedProviders: [providerId],
      reasons: [],
    }),
    connectors: {
      async resolve() {
        throw new Error("No connector expected in receiving integration");
      },
    } as Parameters<typeof createLocalManagerHost>[0]["connectors"],
    connectionGeneration: () => undefined,
    checkOutcome: (...args) => outcome.check(...args),
    assertOutcome: (...args) => outcome.assertCurrent(...args),
    peers: deferred,
    ...(adaptation ? { adaptation } : {}),
  });
  outcome = createManagerOutcomeCheck({
    runtime: () => host!,
    agents,
    assertExecutionAllowed: (captured) => captured.assertCurrent(),
    assertInspectionCurrent: (task, receipt, captured) =>
      host!.evidence.assertInspectionCurrent(task, receipt, captured),
  });
  assembly = createManagerPeerAssembly({
    hostId,
    publicPin,
    grantPath: paths.grants,
    linkPath: paths.links,
    authority,
    host: () => host!,
    agents,
    queue,
    derivePeerSharedKey(pin) {
      const shared = deriveSharedKey(keys.secretKey, importPublicKey(pin));
      proofDerivationObserver?.();
      return shared;
    },
    resource: async (selection, captured) => {
      captured.assertCurrent();
      if (selection.provider !== providerId || selection.model !== resource.model)
        throw new Error("MANAGER_PROVIDER_UNSUPPORTED");
    },
  });
  deferred.attach();
  if (options.startQueue === true) queue.start();
  let mainOpen = true;
  const main: ManagerRequestContext = {
    localOwner: options.localOwner === true,
    ...(options.localOwner ? {} : { principalId: `${hostId}-human` }),
    assertCurrent() {
      if (!mainOpen) throw new Error("Main fixture is closed");
    },
  };
  const ordinary: string[] = [];
  snapshot = new PairingSnapshot(path.join(directory, "pairing"));
  admission = new RemoteOwnerAdmission(snapshot, hostId);
  admission.setManagerPeerDoor(assembly.door);
  const address = Object.values(os.networkInterfaces())
    .flat()
    .find(
      (item) =>
        item?.family === "IPv4" &&
        /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(item.address),
    )?.address;
  if (!address)
    throw new Error(
      "RECEIVING_PREREQUISITE: no same-machine RFC1918 interface for the unchanged native LAN route schema",
    );
  server = new WebSocketServer({ host: address, port: 0, maxPayload: 1048576 });
  await new Promise<void>((resolve, reject) => {
    server!.once("listening", resolve);
    server!.once("error", reject);
  });
  let peerChannelsAvailable = true;
  server.on("connection", (socket) => {
    if (!peerChannelsAvailable) {
      socket.terminate();
      return;
    }
    void attachOwnerLanChannel(socket, keys, (encrypted) => {
      if (hostId === "target" && boundaries) {
        const restore = observeReceivingReplySend(encrypted, boundaries);
        boundaryCleanup.push(restore);
      }
      admission!.attach(
        encrypted,
        async () => {
          ordinary.push("owner-session");
        },
        (peer) => {
          ordinary.push("fallback");
          peer.close(4003, "OWNER_ADMISSION_DENIED");
        },
      );
    });
  });
  const endpoint = server.address();
  if (!endpoint || typeof endpoint === "string") throw new Error("Unexpected receiving endpoint");
  const route: ManagerPeerRoute = {
    offer: {
      kind: OWNER_LAN_EMIT,
      serverId: hostId,
      daemonPublicKeyB64: publicPin,
      endpoint: { address, port: endpoint.port },
    },
  };
  return {
    hostId,
    resource,
    directory,
    projectRoot,
    projectId,
    workspaceId,
    publicPin,
    host,
    assembly,
    agents,
    storage,
    projects,
    workspaces,
    durable,
    queue,
    authority,
    principals,
    calls,
    route,
    main,
    humanContext(principalId: string): ManagerRequestContext {
      return { ...main, principalId };
    },
    async createProjectManager(context = main) {
      if (!context.principalId && !context.localOwner)
        throw new Error("Receiving Session creator identity is absent");
      const captured = captureManagerAuthority(authority, {
        requestId: randomUUID(),
        principalId: context.principalId,
        localOwner: context.localOwner,
        origin: "user",
        assertRequestCurrent: context.assertCurrent,
      });
      captured.assertScope({ kind: "project", projectId, workspaceId, agentId: "new-manager" });
      const created = await createAgentCommand(creation, {
        kind: "session",
        taskMode: "manager",
        ...(context.principalId
          ? { owner: { kind: "device" as const, principalId: context.principalId } }
          : {}),
        config: { ...resource, cwd: projectRoot },
        workspaceId,
        labels: {},
        provisionalTitle: "Project Manager",
        firstAgentContext: { attachments: [] },
        assertCanRun: captured.assertCurrent,
        assertAdmissionCurrent: captured.recheck,
        buildSessionConfig: async (config) => ({ sessionConfig: config }),
        prepareInitialTurn: async (agent, messageId) => {
          const turnAdmission = await host!.control.prepareTurn?.(
            agent.id,
            messageId,
            true,
            context,
          );
          if (!turnAdmission) throw new Error("Actual Session Manager role admission is absent");
          return turnAdmission;
        },
      });
      captured.assertCurrent();
      return created.snapshot;
    },
    shouldPreserveOutcomeOnCreatorRevocation(agentId: string, principalId: string) {
      return outcome.shouldPreserveRunOnCreatorRevocation(agentId, principalId);
    },
    ordinary,
    closeMain() {
      mainOpen = false;
    },
    async control(input: ManagerInput, context = main): Promise<ManagerSnapshot> {
      const result = await host!.control.request(input, randomUUID(), context);
      if (!result.ok) throw new Error(`${result.code}: ${result.message}`);
      return result.snapshot;
    },
    async manage(input: ManagerPeerManagementInput, context = main) {
      return assembly!.management.request(input, randomUUID(), context);
    },
    nativeAuthority(principalId = main.principalId) {
      return captureManagerAuthority(authority, {
        principalId,
        localOwner: main.localOwner,
        requestId: randomUUID(),
        origin: "continuation",
      });
    },
    /** Observe actual key derivation without replacing crypto, keys or its returned bytes. */
    observeProofDerivation(observer: (() => void) | undefined) {
      proofDerivationObserver = observer;
    },
    /** Actual owned socket loss/refusal, preserving the native admission/lease suspension owner. */
    setPeerAvailability(available: boolean) {
      peerChannelsAvailable = available;
      if (!available) for (const socket of server!.clients) socket.terminate();
    },
    close,
  };
}

export async function createReceivingPair(
  options: {
    holdFinalStep?: boolean;
    holdOutcome?: boolean;
    failureCase?: ReceivingFailureCase;
    repair?: boolean;
    observeSdk?: boolean;
    observeInitialization?: boolean;
  } = {},
) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "amble-manager-receiving-"));
  let releaseWork!: () => void;
  const workGate = new Promise<void>((resolve) => {
    releaseWork = resolve;
  });
  let releaseFinalStep!: () => void;
  const finalGate = new Promise<void>((resolve) => {
    releaseFinalStep = resolve;
  });
  let releaseOutcome!: () => void;
  const outcomeGate = new Promise<void>((resolve) => {
    releaseOutcome = resolve;
  });
  const awaitOutcome = () => (options.holdOutcome ? outcomeGate : Promise.resolve());
  let releaseFailureTurn!: () => void;
  const failureGate = new Promise<void>((resolve) => {
    releaseFailureTurn = resolve;
  });
  let releaseRepairWrite!: () => void;
  const repairWriteGate = new Promise<void>((resolve) => {
    releaseRepairWrite = resolve;
  });
  let repairAction: (() => Promise<void>) | undefined;
  const sdkCollector =
    options.observeSdk && options.failureCase === "failed-continue"
      ? createReceivingSdkCollector()
      : undefined;
  const boundaries =
    options.observeInitialization && (options.failureCase === "failed-continue" || options.repair)
      ? createReceivingBoundaryCollector()
      : undefined;
  const executionScenario: ReceivingExecutionScenario | undefined =
    options.failureCase || options.repair
      ? {
          failureCase: options.failureCase,
          repair: options.repair,
          observeSdk: sdkCollector?.record,
          boundaries,
          awaitFailure: () =>
            options.failureCase === "unresolved-terminal" ||
            options.failureCase === "cancelled-turn"
              ? failureGate
              : Promise.resolve(),
          awaitRepairWrite: () => repairWriteGate,
          async repairTurn() {
            if (!repairAction) throw new Error("Actual admitted repair callback is absent");
            await repairAction();
          },
        }
      : undefined;
  const workEvents: Array<{ filename: string; phase: "started" | "completed" }> = [];
  const awaitWork = async (filename: string) => {
    await workGate;
    if (options.holdFinalStep && filename === "a2.txt") await finalGate;
  };
  const observeWork = (filename: string, phase: "started" | "completed") => {
    workEvents.push({ filename, phase });
  };
  const disposals: Array<() => Promise<void>> = [];
  let closing: Promise<void> | undefined;
  const close = () =>
    (closing ??= disposeReceivingSteps([
      () => releaseWork(),
      () => releaseFinalStep(),
      () => releaseOutcome(),
      () => releaseFailureTurn(),
      () => releaseRepairWrite(),
      ...disposals.toReversed(),
      async () => {
        const resolved = path.resolve(directory);
        if (
          path.dirname(resolved) !== path.resolve(os.tmpdir()) ||
          !path.basename(resolved).startsWith("amble-manager-receiving-")
        )
          throw new Error("Unexpected receiving cleanup target");
        await rm(resolved, { recursive: true, force: true });
      },
    ]));
  onTestFinished(close);
  const register = (dispose: () => Promise<void>) => {
    disposals.push(dispose);
  };
  const source = await createReceivingHost(
    directory,
    "source",
    awaitWork,
    register,
    observeWork,
    awaitOutcome,
    { executionScenario },
  );
  const target = await createReceivingHost(
    directory,
    "target",
    awaitWork,
    register,
    observeWork,
    awaitOutcome,
    { executionScenario },
  );
  return {
    source,
    target,
    releaseWork,
    releaseFinalStep,
    releaseOutcome,
    releaseFailureTurn,
    releaseRepairWrite,
    onRepairTurn(action: () => Promise<void>) {
      if (!options.repair) throw new Error("Repair fixture was not selected");
      repairAction = action;
    },
    workEvents,
    sdkObserved: sdkCollector?.observation,
    boundaries,
    ownObserverCleanup(dispose: () => void | Promise<void>) {
      register(async () => dispose());
    },
    close,
  };
}
export type ReceivingPair = Awaited<ReturnType<typeof createReceivingPair>>;

function receivingPlan(
  pair: ReceivingPair,
  dependencyGraph: boolean,
  failurePolicy?: "block" | "continue",
) {
  const { source, target } = pair;
  const placement = {
    hostId: target.hostId,
    projectId: target.projectId,
    workspaceId: target.workspaceId,
  };
  const local = {
    hostId: source.hostId,
    projectId: source.projectId,
    workspaceId: source.workspaceId,
  };
  let specs = dependencyGraph
    ? [
        { ...local, id: "a1", specialistId: "writer-a1", path: "a1.txt", dependencyIds: [] },
        {
          ...placement,
          id: "b1",
          specialistId: "writer-b1",
          path: "b1.txt",
          dependencyIds: ["a1"],
        },
        { ...local, id: "a2", specialistId: "writer-a2", path: "a2.txt", dependencyIds: ["b1"] },
      ]
    : [
        {
          ...placement,
          id: "write",
          specialistId: "writer",
          path: "report.txt",
          dependencyIds: [],
        },
      ];
  let teamName = dependencyGraph ? "Dependency report specialists" : "Report specialists";
  let teamId = dependencyGraph ? "dependency-reports" : "reports";
  if (failurePolicy) {
    specs = [
      { ...local, id: "a1", specialistId: "collector-a1", path: "a1.txt", dependencyIds: [] },
      {
        ...placement,
        id: "b1",
        specialistId: "writer-b1",
        path: "report.txt",
        dependencyIds: ["a1"],
      },
    ];
    teamName = "Native failure report specialists";
    teamId = "failure-reports";
  }
  return {
    placement,
    specs,
    teamName,
    teamId,
    output:
      dependencyGraph && !failurePolicy
        ? { ...local, path: "a2.txt" }
        : { ...placement, path: "report.txt" },
    defaultRequest: dependencyGraph
      ? "Save the dependency-chain year reports"
      : "Save the two-year report",
  };
}

export async function prepareReceivingTask(
  pair: ReceivingPair,
  options: {
    dependencyGraph?: boolean;
    failurePolicy?: "block" | "continue";
    includeSelectedSource?: boolean;
    sourceContext?: ManagerRequestContext;
    request?: string;
  } = {},
) {
  const { source, target } = pair;
  const context = options.sourceContext ?? source.main;
  const control = (input: ManagerInput) => source.control(input, context);
  const manage = (input: ManagerPeerManagementInput) => source.manage(input, context);
  const resolved = await control({ action: "resolve", scope: { kind: "host" } });
  const managerId = resolved.manager.id;
  const selected: ManagerSelectedSource = {
    kind: "local",
    id: "selected-years",
    title: "Approved year data",
    hostId: source.hostId,
    projectId: source.projectId,
    workspaceId: source.workspaceId,
    path: "selected.md",
    format: "md",
    selectionRevision: 1,
  };
  const alreadySelected = resolved.projects?.some((project) =>
    project.sources.some((item) => item.id === selected.id),
  );
  const selection = alreadySelected
    ? resolved
    : await control({
        action: "setProjectContext",
        managerId,
        hostId: source.hostId,
        projectId: source.projectId,
        workspaceId: source.workspaceId,
        expectedRevision: 0,
        description: "Selected report input",
        sources: [selected],
      });
  const savedSource = selection.projects
    ?.flatMap((project) => project.sources)
    .find((item) => item.id === selected.id);
  if (!savedSource) throw new Error("Actual host-stamped source selection is absent");
  const selectedEvidence = await source.host.nativeSelectedKnowledge(
    [selected.id],
    source.nativeAuthority(context.principalId),
  );
  if (selectedEvidence.length !== 1 || selectedEvidence[0]?.availability !== "available")
    throw new Error(`Actual selected source unavailable: ${JSON.stringify(selectedEvidence)}`);
  const catalogue = await target.manage({ action: "catalogue" });
  if (catalogue.kind !== "catalogue")
    throw new Error(`Native target catalogue unavailable: ${JSON.stringify(catalogue)}`);
  const saved = await manage({
    action: "saveCatalogue",
    catalogue: catalogue.catalogue,
    route: target.route,
  });
  if (saved.kind !== "saved") throw new Error("Source native catalogue save failed");
  const { placement, specs, teamName, teamId, output, defaultRequest } = receivingPlan(
    pair,
    options.dependencyGraph === true,
    options.failurePolicy,
  );
  const teamSnapshot = resolved.teams.some((team) => team.name === teamName)
    ? resolved
    : await control({
        action: "saveTeam",
        managerId,
        team: {
          id: teamId,
          name: teamName,
          purpose: "Report",
          scope: { kind: "cross-project" },
          members: [
            ...specs.map((step) => ({
              id: step.specialistId,
              role: "Writer",
              purpose: "Save actual report",
              resource: receivingResource,
              placements: [],
            })),
            {
              id: "reviewer",
              role: "Reviewer",
              purpose: "Check actual report",
              resource: receivingResource,
              placements: [],
            },
          ],
        },
      });
  const team = teamSnapshot.teams.find((item) => item.name === teamName);
  if (!team) throw new Error("Native team was not saved");
  const proposal: ManagerProposalEdit = {
    title: "Saved year report",
    outcome: "Report contains both approved year values",
    projects: [
      {
        hostId: source.hostId,
        projectId: source.projectId,
        workspaceId: source.workspaceId,
        name: "Input",
        hostName: source.hostId,
      },
      { ...placement, name: "Output", hostName: target.hostId },
    ],
    teamId: team.id,
    teamName: team.name,
    teamPurpose: team.purpose,
    sources: options.includeSelectedSource === false ? [] : [savedSource],
    manifestRevision: 0,
    sourceEvidence: [],
    steps: specs.map((step) => ({
      hostId: step.hostId,
      projectId: step.projectId,
      workspaceId: step.workspaceId,
      id: step.id,
      specialistId: step.specialistId,
      title: options.failurePolicy && step.id === "a1" ? "Collect A1 prerequisites" : "Save report",
      objective:
        options.failurePolicy && step.id === "a1"
          ? `Collect A1 approved year prerequisites:\n${receivingReport}`
          : `Save ${step.path} containing these approved values:\n${receivingReport}`,
      resource: receivingResource,
      dependencyIds: step.dependencyIds,
      dependencyFailure: options.failurePolicy ?? "block",
      expectedOutputs: options.failurePolicy && step.id === "a1" ? [] : [step.path],
      completionCriteria: [
        options.includeSelectedSource === false
          ? "Both approved year values"
          : "Both actual selected years",
      ],
    })),
    reviewer: {
      ...placement,
      specialistId: "reviewer",
      role: "Reviewer",
      resource: receivingResource,
      criteria: [
        options.includeSelectedSource === false
          ? "Saved values match the approved task values"
          : "Saved values match selected source",
      ],
    },
    limits,
    output,
  };
  const request = options.request ?? defaultRequest;
  const proposed = await control({
    action: "propose",
    managerId,
    request,
    proposal,
  });
  const task = proposed.tasks.find((item) => item.request === request && !item.approved);
  if (!task) throw new Error("Actual task was not proposed");
  const approval = await source.host.control.request(
    {
      action: "approve",
      taskId: task.id,
      expectedRevision: task.revision,
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    },
    randomUUID(),
    context,
  );
  if (!approval.ok)
    throw new Error(
      `Actual approval request failed: ${JSON.stringify({
        approval,
        task: source.host.store.getTask(task.id, "owner")?.task,
      })}`,
    );
  return source.host.store.getTask(task.id, "owner")!.task;
}
export async function enrollReceivingTask(
  pair: ReceivingPair,
  task: ManagerTask,
  sourceContext = pair.source.main,
) {
  const { source, target } = pair;
  const challenge = await target.manage({
    action: "challenge",
    sourceHostId: source.hostId,
    sourcePin: source.publicPin,
    sourceTaskId: task.id,
    proposalDigest: task.proposal.digest,
    targetProjectId: target.projectId,
    targetWorkspaceId: target.workspaceId,
  });
  if (challenge.kind !== "challenge")
    throw new Error(`Native target challenge failed: ${JSON.stringify(challenge)}`);
  const proof = await source.manage(
    { action: "proveEnrollment", challenge: challenge.challenge },
    sourceContext,
  );
  if (proof.kind !== "proof")
    throw new Error(`Native source approval proof failed: ${JSON.stringify(proof)}`);
  const enrolled = await target.manage({ action: "enroll", proof: proof.proof });
  if (enrolled.kind !== "binding")
    throw new Error(`Native target enrollment failed: ${JSON.stringify(enrolled)}`);
  const saved = await source.manage(
    {
      action: "saveLink",
      binding: enrolled.binding,
      route: target.route,
    },
    sourceContext,
  );
  if (saved.kind !== "saved")
    throw new Error(`Native source link failed: ${JSON.stringify(saved)}`);
  return { binding: enrolled.binding, proof: proof.proof };
}
export async function readReceivingOutput(pair: ReceivingPair) {
  return readFile(path.join(pair.target.projectRoot, "report.txt"), "utf8");
}
