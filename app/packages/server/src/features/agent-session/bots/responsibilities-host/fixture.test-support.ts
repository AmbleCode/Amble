import { vi } from "vitest";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import type { SongAgentBinding } from "@getpaseo/protocol/song-pages";
import type { SongConnectionMonitorSource } from "@getpaseo/protocol/song-connections";
import type { SongResponsibilitiesRequest } from "@getpaseo/protocol/song-responsibilities";
import type { StoredAgentRecord } from "../../../../server/agent/agent-storage.js";
import type { AgentInitializationContext } from "../../../../server/agent/agent-manager.js";
import type { ScheduleResponsibilityAdmission } from "../../../../server/schedule/service.js";
import { BotsRuntimeService } from "../runtime/index.js";
import type { BotsResponsibilityPersistence } from "../responsibilities/index.js";
import type { BotsOwnerAccess } from "../session/index.js";
import { createBotsResponsibilitiesHost, type BotsResponsibilitiesHostPorts } from "./index.js";

export const agentId = "11111111-1111-4111-8111-111111111111";
export const target = { serverId: "host", agentId, dotId: "dot", workspaceId: "workspace" };
export function fixture() {
  let allowed = true;
  let full = true;
  let generation = 0;
  let currentMessage: string | null = null;
  let busy = false;
  let pendingBackgroundWork = false;
  let live: ReturnType<BotsResponsibilitiesHostPorts["manager"]["getAgent"]> = null;
  let record: StoredAgentRecord = {
    id: agentId,
    metadata: {},
    provider: "claude",
    cwd: process.cwd(),
    workspaceId: "workspace",
    owner: { kind: "device", principalId: "original-device" },
    config: { model: "reviewed-model" },
    labels: {},
    lastStatus: "closed",
    createdAt: "2026-10-20T00:00:00Z",
    updatedAt: "2026-10-20T00:00:00Z",
  };
  const page: SongAgentBinding = {
    agentId,
    dotId: "dot",
    spaceIds: ["space"],
    defaultSpaceId: "space",
    mode: "read",
    revision: 1,
  };
  const storage = { get: vi.fn(async () => structuredClone(record)) };
  const principal = vi.fn((id: string) => {
    if (id !== "original-device" || !full) throw new Error("OWNER_CREDENTIAL_DENIED");
    return { permissions: ["daemon.manage", "automation.manage", "workspace.write"] };
  });
  const owner: BotsOwnerAccess = {
    ownerId: "owner",
    actor: "owner",
    callerId: "reviewing-local-owner",
    current: () => allowed,
    authorize: async () => allowed,
    authorizeAgent: async () => allowed,
  };
  let saved: unknown = null;
  const fences: Record<string, unknown> = {};
  const persistence: BotsResponsibilityPersistence = {
    load: async () => structuredClone(saved),
    save: async (_id, value, check) => {
      check();
      saved = structuredClone(value);
    },
    loadFences: async () => structuredClone(fences),
    fence: async (_id, id, revision) => {
      fences[id] = revision;
    },
  };
  let runtimeState: unknown = null,
    runtimeFence: unknown = null;
  const runtime = new BotsRuntimeService({
    persistence: {
      load: async () => runtimeState,
      save: async (_id, state) => {
        runtimeState = state;
      },
      loadFence: async () => runtimeFence,
      fence: async (_id, state) => {
        runtimeFence = state;
      },
    },
    isSongAgent: async () => true,
  });
  const rows = new Map<string, StoredSchedule>();
  let admission!: ScheduleResponsibilityAdmission;
  const createSchedule = (id: string, runId?: string): StoredSchedule => ({
    id,
    name: null,
    prompt: "Reviewed follow-up",
    cadence: { type: "at", at: new Date(Date.now() + 60000).toISOString() },
    target: { type: "agent", agentId },
    status: "active",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    nextRunAt: new Date(Date.now() + 60000).toISOString(),
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: 1,
    runs: runId
      ? [
          {
            id: runId,
            status: "running",
            scheduledFor: new Date().toISOString(),
            startedAt: new Date().toISOString(),
            endedAt: null,
            agentId,
            workspaceId: "workspace",
            output: null,
            error: null,
          },
        ]
      : [],
  });
  const workspaces = {
    get: vi.fn(async () => ({
      workspaceId: "workspace",
      projectId: "project",
      cwd: process.cwd(),
      archivedAt: null,
    })),
  } as unknown as BotsResponsibilitiesHostPorts["authority"]["workspaces"];
  workspaces.capturePlacement = vi.fn(async (id) => {
    const value = await workspaces.get(id);
    if (!value || value.archivedAt) throw new Error("DEVELOPER_ACCESS_DENIED");
    return { record: Object.freeze(structuredClone(value)), assertCurrent: () => {} };
  });
  const projects = {
    get: vi.fn(async () => ({
      projectId: "project",
      rootPath: process.cwd(),
      archivedAt: null,
    })),
  } as unknown as BotsResponsibilitiesHostPorts["authority"]["projects"];
  projects.capturePlacement = vi.fn(async (id) => {
    const value = await projects.get(id);
    if (!value || value.archivedAt) throw new Error("DEVELOPER_ACCESS_DENIED");
    return { record: Object.freeze(structuredClone(value)), assertCurrent: () => {} };
  });
  const ports: BotsResponsibilitiesHostPorts = {
    serverId: "host",
    directory: process.cwd(),
    storage,
    manager: {
      getAgent: () => live,
      hasInFlightRun: () => busy,
      hasPendingBackgroundWork: () =>
        pendingBackgroundWork ||
        (!!live?.managedGoal && live.managedGoal.goal.status !== "complete"),
      getCurrentForegroundRun: () =>
        currentMessage ? { clientMessageId: currentMessage, turnId: "turn" } : null,
    },
    authority: {
      workspaces,
      projects,
      principal,
      allowsModel: () => true,
      isRemoteProvider: () => false,
    },
    pages: {
      execute: vi.fn(async () => ({
        type: "bindings" as const,
        bindings: [structuredClone(page)],
      })),
    },
    connections: {
      assertMonitorCoverage: vi.fn(async () => {}),
      validatePrelaunchMonitorSources: vi.fn(async (_access, _sources, check) => {
        check?.();
        return () => check?.();
      }),
    },
    runtime,
    persistence,
    schedules: {
      setResponsibilityAdmission: (next) => {
        admission = next;
      },
      list: async () => [...rows.values()],
      inspect: async (id) => {
        const row = rows.get(id);
        if (!row) throw new Error("missing schedule");
        return structuredClone(row);
      },
      pause: vi.fn(async (id) => {
        const row = rows.get(id)!;
        row.status = "paused";
        return structuredClone(row);
      }),
      cancelRun: vi.fn(async () => ({ status: "not_current" as const })),
      reserveResponsibilityWake: vi.fn(async (input, check) => {
        check();
        const row = rows.get(input.id) ?? createSchedule(input.id);
        row.prompt = input.prompt;
        row.cadence = { type: "at", at: input.at };
        row.nextRunAt = input.at;
        rows.set(row.id, row);
        return structuredClone(row);
      }),
    },
    delivery: {
      deliver: vi.fn(async (_record, _update, checkAsync, check) => {
        await checkAsync();
        check();
      }),
    },
  };
  const source: SongConnectionMonitorSource = {
    target: { agentId, dotId: "dot", workspaceId: "workspace" },
    serverName: "registered-mail",
    pageBindingRevision: 1,
    bindingRevision: 1,
    globalRevision: 1,
    specialistRevision: 1,
    catalogRevision: 1,
    configRevision: "a".repeat(64),
    operation: { kind: "tool", name: "read", arguments: { mailbox: "reviewed-inbox" } },
    scope: "exact-operation",
    expiresAt: Date.now() + 86400000,
    seal: "b".repeat(64),
  };
  const request = (): Extract<SongResponsibilitiesRequest, { action: "create" }> => ({
    action: "create",
    requestId: "1",
    target,
    expectedProvider: "claude",
    expectedModel: "reviewed-model",
    name: "Inbox check",
    objective: "Read the approved inbox",
    updateCriteria: "New relevant message",
    sourceCeiling: [structuredClone(source)],
    nextWakeAt: new Date(Date.now() + 60000).toISOString(),
    budget: { maxWakes: 4, expiresAt: new Date(Date.now() + 3600000).toISOString() },
  });
  const context = (): AgentInitializationContext => ({
    agentId,
    workspaceId: "workspace",
    owner: record.owner,
    labels: {},
    config: { provider: "claude", model: "reviewed-model", cwd: record.cwd },
    launchConfig: { provider: "claude", model: "reviewed-model", cwd: record.cwd },
  });
  return {
    ports,
    owner,
    page,
    principal,
    storage,
    runtime,
    source,
    rows,
    persistence,
    request,
    context,
    createSchedule,
    create: () => createBotsResponsibilitiesHost(ports),
    admission: () => admission,
    record: () => record,
    replace: (value: StoredAgentRecord) => {
      record = value;
    },
    revoke: () => {
      full = false;
    },
    denySession: () => {
      allowed = false;
    },
    observe: (message: string | null) => {
      currentMessage = message;
    },
    busy: (value: boolean) => {
      busy = value;
    },
    pendingBackground: (value: boolean) => {
      pendingBackgroundWork = value;
    },
    live: (value: typeof live) => {
      live = value;
    },
    generation: () => generation,
    invalidate: () => {
      generation++;
    },
  };
}
