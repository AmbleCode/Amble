import { vi } from "vitest";
import type {
  SongResponsibilitiesRequest,
  SongResponsibilitiesResult,
  SongResponsibility,
  SongResponsibilityControl,
} from "@getpaseo/protocol/song-responsibilities";
import type {
  SongConnectionMonitorSource,
  SongConnectionSnapshot,
  SongConnectionsRequest,
  SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";
import { createResponsibilityDraftStore } from "./storage";
import { createResponsibilityModel, type ResponsibilityPorts } from "./model";
import type { ResponsibilitySelection } from "./draft";

export const selection: ResponsibilitySelection = {
  dotId: "dot",
  serverId: "computer",
  workspaceId: "workspace",
  agentId: "0b57db18-9b8c-41c4-b024-315d898150c6",
  provider: "claude",
  model: "test-model",
};
export const target = {
  dotId: selection.dotId,
  serverId: selection.serverId,
  workspaceId: selection.workspaceId,
  agentId: selection.agentId,
};
export const connectionTarget = {
  agentId: selection.agentId,
  dotId: selection.dotId,
  workspaceId: selection.workspaceId,
};
export const clockNow = Date.parse("2026-10-20T10:00:00Z");
export const nextWakeAt = "2026-10-21T10:00:00Z";
export const expiresAt = "2026-10-22T10:00:00Z";
export const source: SongConnectionMonitorSource = {
  target: connectionTarget,
  serverName: "mail",
  pageBindingRevision: 1,
  bindingRevision: 1,
  globalRevision: 1,
  specialistRevision: 1,
  catalogRevision: 2,
  configRevision: "a".repeat(64),
  operation: { kind: "tool", name: "lookup", arguments: { folder: "reviewed-folder" } },
  scope: "exact-operation",
  expiresAt: Date.parse(expiresAt),
  seal: "b".repeat(64),
};
export function record(patch: Partial<SongResponsibility> = {}): SongResponsibility {
  return {
    id: "responsibility-one",
    target,
    provider: "claude",
    model: "test-model",
    name: "Review priority messages",
    objective: "Keep the reviewed mailbox on track",
    updateCriteria: "Report actionable changes or decisions",
    sourceCeiling: [source],
    revision: 1,
    status: "waiting",
    desiredState: "active",
    nextWakeAt,
    scheduleId: "schedule-one",
    activeWake: null,
    progress: "Waiting for first check",
    lastSuccessfulCoverage: null,
    lastReport: null,
    lastMeaningfulDigest: null,
    budget: { maxWakes: 5, expiresAt },
    wakesUsed: 0,
    cleanup: "none",
    updatedAt: "2026-10-20T10:00:00Z",
    ...patch,
  };
}
export function control(
  value: SongResponsibility,
  code: SongResponsibilityControl["code"] = null,
): SongResponsibilityControl {
  return {
    id: value.id,
    target: value.target,
    revision: value.revision,
    status: value.status,
    desiredState: value.desiredState,
    code,
  };
}
export function snapshotResult(
  input: SongResponsibilitiesRequest,
  records: SongResponsibility[],
  nextRequestId = "1",
): SongResponsibilitiesResult | null {
  if (input.action === "control_snapshot")
    return { type: "controls", controls: records.map((value) => control(value)), nextRequestId };
  if (input.action === "snapshot")
    return {
      type: "snapshot",
      records: records.filter((value) => !input.recordId || value.id === input.recordId),
      nextRequestId,
    };
  return null;
}
export function connectionsSnapshot(): SongConnectionSnapshot {
  return {
    target: connectionTarget,
    binding: { ...connectionTarget, pageBindingRevision: 1, revision: 1, managed: true },
    currentPageBindingRevision: 1,
    nativeMcpSuppressed: true,
    global: { enabled: true, revision: 1 },
    specialist: { enabled: true, revision: 1 },
    actions: [],
    retiredThrough: 0,
    servers: [
      {
        name: "mail",
        transport: "http",
        supported: true,
        configRevision: "a".repeat(64),
        enabled: true,
        catalogRevision: 2,
        toolCount: 1,
        stale: false,
        capabilities: {
          status: "supported",
          auth: "registered-headers",
          tools: true,
          resources: true,
          structuredContent: true,
          resourceTemplates: false,
          subscriptions: false,
          oauth: false,
          scope: "exact-operation",
          code: null,
        },
      },
    ],
  };
}
export function fixture(initialRecords: SongResponsibility[] = []) {
  const values = new Map<string, string>();
  const storage = {
    getItem: vi.fn(async (key: string) => values.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
  };
  let current = true;
  let authority = "initial-owner";
  const execute = vi.fn(
    async (input: SongResponsibilitiesRequest): Promise<SongResponsibilitiesResult> => {
      const snapshot = snapshotResult(input, initialRecords);
      if (snapshot) return snapshot;
      if (input.action === "recover")
        return { type: "recovery", status: "not_found", record: null, nextRequestId: "1" };
      return { type: "responsibility", record: record({ revision: 2 }), nextRequestId: "2" };
    },
  );
  const connections = vi.fn(
    async (input: SongConnectionsRequest): Promise<SongConnectionsResult> => {
      if (input.action === "snapshot") return { type: "snapshot", snapshot: connectionsSnapshot() };
      if (input.action === "read_catalog")
        return {
          type: "catalog",
          catalog: {
            serverName: "mail",
            revision: 2,
            configRevision: "a".repeat(64),
            enabled: true,
            partial: false,
            observedAt: clockNow,
            tools: [
              {
                name: "lookup",
                title: "Look up mail",
                description: "Untrusted server description",
                enabled: true,
                requiresApproval: true,
                readOnlyHint: true,
              },
            ],
            resources: [],
          },
        };
      if (input.action === "describe_tool")
        return {
          type: "tool",
          tool: {
            name: "lookup",
            title: "Look up mail",
            description: "",
            enabled: true,
            requiresApproval: true,
            readOnlyHint: true,
          },
          catalogRevision: 2,
          configRevision: "a".repeat(64),
          inputSchema:
            '{"type":"object","properties":{"folder":{"type":"string"}},"required":["folder"]}',
        };
      if (input.action === "capture_monitor_source")
        return {
          type: "monitor-source",
          source: { ...source, operation: input.operation, expiresAt: input.expiresAt },
        };
      throw new Error("SONG_CONNECTIONS_DENIED");
    },
  );
  const ports: ResponsibilityPorts = {
    execute,
    connections,
    drafts: createResponsibilityDraftStore(storage),
    isCurrent: () => current,
    authorityKey: () => authority,
    now: () => clockNow,
    confirm: vi.fn(async () => true),
    exactStop: vi.fn(async () => {}),
    openConversation: vi.fn(async () => {}),
    openConnections: vi.fn(),
    openSchedules: vi.fn(),
  };
  return {
    ports,
    storage,
    values,
    execute,
    connections,
    model: createResponsibilityModel(selection, ports),
    setCurrent: (value: boolean) => {
      current = value;
    },
    changeAuthority: () => {
      authority += "-new";
    },
  };
}
export async function ready(f: ReturnType<typeof fixture>) {
  f.model.setActive(true);
  await vi.waitFor(() => {
    if (!f.model.getSnapshot().ready || f.model.getSnapshot().busy) throw new Error("not ready");
  });
  return f.model;
}
export async function fill(f: ReturnType<typeof fixture>) {
  const model = f.model;
  model.setText("name", "Review priority messages");
  model.setText("objective", "Keep reviewed sources on track");
  model.setText("updateCriteria", "Report meaningful changes or required decisions");
  model.setText("nextWakeAt", nextWakeAt);
  model.setText("maxWakes", "5");
  model.setText("expiresAt", expiresAt);
  await vi.waitFor(() => {
    if (model.getSnapshot().savingDraft) throw new Error("saving");
  });
  model.review();
}
