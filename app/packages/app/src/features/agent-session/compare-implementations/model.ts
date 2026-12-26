import type { AgentProfile } from "@getpaseo/protocol/messages";

export type RunStatus =
  | "pending"
  | "prepared"
  | "starting"
  | "initializing"
  | "running"
  | "idle"
  | "error"
  | "closed"
  | "unknown"
  | "archived";
export interface ComparisonRun {
  workspaceId: string;
  agentId: string;
  branch: string;
  cwd: string | null;
  profile: AgentProfile;
  status: RunStatus;
  reviewedHead: string | null;
}
export interface Comparison {
  version: 1;
  id: string;
  task: string;
  createdAt: string;
  baseHead: string;
  targetBranch: string;
  phase: "preparing" | "running" | "review" | "integrating" | "integrated" | "unknown";
  selected: 0 | 1 | null;
  runs: [ComparisonRun, ComparisonRun];
}
export interface ComparisonDraft {
  task: string;
  profiles: [string, string];
}
export interface ComparisonScope {
  serverId: string;
  workspaceId: string;
  projectId: string;
  cwd: string;
}
export interface CheckoutObservation {
  head: string | null;
  branch: string | null;
  dirty: boolean;
  inProgress: boolean;
}
export interface RunObservation {
  status: RunStatus;
  busy: boolean;
}
export interface ComparisonPersistence {
  load(): Promise<{ records: Comparison[]; draft: ComparisonDraft }>;
  save(record: Comparison): Promise<void>;
  saveDraft(draft: ComparisonDraft): Promise<void>;
}
export interface ComparisonPorts {
  /** Rechecks focus, current settings, client generation, connection and project access. */
  canRead(): boolean;
  canWrite(): boolean;
  providerAllowed(provider: string): boolean;
  newId(): string;
  now(): string;
  storage: ComparisonPersistence;
  snapshot(workspaceId: string): Promise<CheckoutObservation>;
  prepare(input: {
    comparison: Comparison;
    run: ComparisonRun;
  }): Promise<{ workspaceId: string; cwd: string }>;
  launch(input: { comparison: Comparison; run: ComparisonRun }): Promise<void>;
  observe(run: ComparisonRun): Promise<RunObservation>;
  stop(run: ComparisonRun): Promise<void>;
  integrate(run: ComparisonRun, targetBranch: string): Promise<void>;
  archive(run: ComparisonRun): Promise<void>;
}
export interface ComparisonState {
  loaded: boolean;
  busy: boolean;
  draft: ComparisonDraft;
  records: Comparison[];
  error: string | null;
}
export function comparisonAccess(input: {
  connected: boolean;
  workspacePresent: boolean;
  projectPresent: boolean;
  permissions?: readonly string[];
  features?: { gitTools?: boolean; workspaceMultiplicity?: boolean };
}): boolean {
  return (
    input.connected &&
    input.workspacePresent &&
    input.projectPresent &&
    ["workspace.read", "workspace.write", "workspace.manage"].every((permission) =>
      input.permissions?.includes(permission),
    ) &&
    input.features?.gitTools === true &&
    input.features.workspaceMultiplicity === true
  );
}
export function comparisonEntry(enabled: boolean, hasSaved: boolean, allowed: boolean) {
  if (!allowed) return null;
  if (enabled) return "start";
  if (hasSaved) return "saved";
  return null;
}
export const runSettled = (status: RunStatus) => ["idle", "error", "closed"].includes(status);
function pathIdentity(path: string): string {
  return /^[a-z]:[\\/]|^\\\\/i.test(path)
    ? path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
    : path.replace(/\/+$/, "");
}

interface WorktreeIsolation {
  workspace: Awaited<ReturnType<ComparisonPorts["prepare"]>>;
  expectedWorkspaceId: string;
  sourceCwd: string;
  siblingCwd: string | null;
}

function assertWorktreeIsolation({
  workspace,
  expectedWorkspaceId,
  sourceCwd,
  siblingCwd,
}: WorktreeIsolation) {
  if (
    workspace.workspaceId !== expectedWorkspaceId ||
    !workspace.cwd ||
    pathIdentity(workspace.cwd) === pathIdentity(sourceCwd) ||
    (siblingCwd && pathIdentity(workspace.cwd) === pathIdentity(siblingCwd))
  )
    throw new Error("COMPARE_ISOLATION_REQUIRED");
}

interface CheckoutExpectation {
  head: string;
  branch: string;
  diagnostic: "COMPARE_BASE_CHANGED" | "COMPARE_TARGET_CHANGED";
}

function assertCheckoutMatches(checkout: CheckoutObservation, expected: CheckoutExpectation) {
  if (
    checkout.head !== expected.head ||
    checkout.branch !== expected.branch ||
    checkout.dirty ||
    checkout.inProgress
  )
    throw new Error(expected.diagnostic);
}

export function integrationGuard(
  record: Comparison,
  side: 0 | 1,
  target: CheckoutObservation,
  source: CheckoutObservation,
  agents: readonly RunObservation[],
): string | null {
  if (record.phase !== "review" || record.selected !== null) return "COMPARE_REVIEW_REQUIRED";
  if (agents.length !== 2 || agents.some((agent) => agent.busy || !runSettled(agent.status)))
    return "COMPARE_RUNS_ACTIVE";
  if (!source.head || source.head !== record.runs[side].reviewedHead)
    return "COMPARE_REVIEW_CHANGED";
  if (source.branch !== record.runs[side].branch || source.dirty || source.inProgress)
    return "COMPARE_SOURCE_NOT_CLEAN";
  if (
    target.head !== record.baseHead ||
    target.branch !== record.targetBranch ||
    target.dirty ||
    target.inProgress
  )
    return "COMPARE_TARGET_CHANGED";
  return null;
}

/** Coordinates two ordinary creations; owns no provider runtime, scheduler or Git executor. */
export function openComparisonModel(scope: ComparisonScope, ports: ComparisonPorts) {
  let state: ComparisonState = {
    loaded: false,
    busy: false,
    draft: { task: "", profiles: ["", ""] },
    records: [],
    error: null,
  };
  const listeners = new Set<() => void>();
  let draftWrites = Promise.resolve();
  let loadGeneration = 0;
  const publish = (patch: Partial<ComparisonState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const read = () => {
    if (!ports.canRead()) throw new Error("COMPARE_ACCESS_UNAVAILABLE");
  };
  const write = () => {
    read();
    if (!ports.canWrite()) throw new Error("COMPARE_READ_ONLY");
  };
  const save = async (record: Comparison) => {
    await ports.storage.save(record);
    publish({
      records: [record, ...state.records.filter((existing) => existing.id !== record.id)],
    });
  };
  const updateRun = (
    record: Comparison,
    side: 0 | 1,
    patch: Partial<ComparisonRun>,
  ): Comparison => {
    const runs: Comparison["runs"] = [{ ...record.runs[0] }, { ...record.runs[1] }];
    runs[side] = { ...runs[side], ...patch };
    return { ...record, runs };
  };
  const operation = async (work: () => Promise<void>) => {
    if (state.busy || !state.loaded) return;
    publish({ busy: true, error: null });
    try {
      await work();
    } catch (error) {
      // RPC details stay in their owning workspace. Never render arbitrary host paths/output.
      // A blocked archive is the exception: its message says what archiving would lose.
      const shown =
        error instanceof Error &&
        (error.name === "WorkspaceArchiveBlockedError" || /^COMPARE_[A-Z_]+$/.test(error.message));
      publish({ error: shown ? error.message : "COMPARE_OPERATION_UNAVAILABLE" });
    } finally {
      publish({ busy: false });
    }
  };
  const find = (id: string) => {
    const record = state.records.find((item) => item.id === id);
    if (!record) throw new Error("COMPARE_RECORD_UNAVAILABLE");
    return record;
  };
  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load: async () => {
      if (state.loaded) return;
      const generation = ++loadGeneration;
      try {
        read();
        const loaded = await ports.storage.load();
        if (generation !== loadGeneration || state.loaded) return;
        read();
        publish({ ...loaded, loaded: true });
      } catch {
        if (generation === loadGeneration && !state.loaded)
          publish({ error: "COMPARE_STORAGE_UNAVAILABLE" });
      }
    },
    setDraft: (draft: ComparisonDraft) => {
      if (!ports.canWrite() || !state.loaded || state.busy) return;
      publish({ draft });
      draftWrites = draftWrites.catch(() => undefined).then(() => ports.storage.saveDraft(draft));
      void draftWrites.catch(() => publish({ error: "COMPARE_STORAGE_UNAVAILABLE" }));
    },
    start: (profiles: [AgentProfile, AgentProfile]) =>
      operation(async () => {
        write();
        await draftWrites;
        const task = state.draft.task.trim();
        if (
          !task ||
          task.length > 32_000 ||
          profiles.some((profile) => !profile.provider || !ports.providerAllowed(profile.provider))
        )
          throw new Error("COMPARE_TASK_OR_PROVIDER_UNAVAILABLE");
        if (state.records.length >= 20) throw new Error("COMPARE_HISTORY_FULL");
        if (
          state.records.some(
            (item) =>
              item.phase !== "integrated" &&
              (item.phase !== "review" || item.runs.some((run) => !runSettled(run.status))),
          )
        )
          throw new Error("COMPARE_EXISTING_RUNS_UNRESOLVED");
        const base = await ports.snapshot(scope.workspaceId);
        write();
        if (!base.head || !base.branch || base.dirty || base.inProgress)
          throw new Error("COMPARE_CLEAN_BRANCH_REQUIRED");
        const id = ports.newId();
        const runs = ([0, 1] as const).map(
          (side): ComparisonRun => ({
            workspaceId: `wks_${ports.newId().replace(/-/g, "").slice(0, 16)}`,
            agentId: ports.newId(),
            branch: `compare-${id}-${side === 0 ? "a" : "b"}`,
            cwd: null,
            profile: profiles[side],
            status: "pending",
            reviewedHead: null,
          }),
        ) as Comparison["runs"];
        let record: Comparison = {
          version: 1,
          id,
          task,
          createdAt: ports.now(),
          baseHead: base.head,
          targetBranch: base.branch,
          phase: "preparing",
          selected: null,
          runs,
        };
        await save(record);
        try {
          for (const side of [0, 1] as const) {
            write();
            const workspace = await ports.prepare({ comparison: record, run: record.runs[side] });
            const siblingCwd = record.runs[1 - side].cwd;
            assertWorktreeIsolation({
              workspace,
              expectedWorkspaceId: record.runs[side].workspaceId,
              sourceCwd: scope.cwd,
              siblingCwd,
            });
            record = updateRun(record, side, { cwd: workspace.cwd, status: "prepared" });
            await save(record);
            write();
            const starting = await ports.snapshot(workspace.workspaceId);
            assertCheckoutMatches(starting, {
              head: base.head,
              branch: record.runs[side].branch,
              diagnostic: "COMPARE_BASE_CHANGED",
            });
          }
          write();
          const target = await ports.snapshot(scope.workspaceId);
          write();
          assertCheckoutMatches(target, {
            head: base.head,
            branch: base.branch,
            diagnostic: "COMPARE_TARGET_CHANGED",
          });
          for (const side of [0, 1] as const) {
            write();
            if (!ports.providerAllowed(record.runs[side].profile.provider))
              throw new Error("COMPARE_TASK_OR_PROVIDER_UNAVAILABLE");
            record = updateRun(record, side, { status: "starting" });
            await save(record);
            write();
            await ports.launch({ comparison: record, run: record.runs[side] });
            record = updateRun(record, side, { status: "running" });
            await save(record);
          }
          await save({ ...record, phase: "running" });
        } catch (error) {
          await save({ ...record, phase: "unknown" });
          throw error;
        }
      }),
    refresh: (id: string) =>
      operation(async () => {
        read();
        let record = find(id);
        // Creation can be reconciled by reading the two preassigned agent IDs. A merge
        // with an uncertain outcome is recovered only through the canonical Git owner.
        if (
          record.phase === "integrating" ||
          (record.phase === "unknown" && record.selected !== null)
        )
          throw new Error("COMPARE_CHECK_WORKSPACES");
        for (const side of [0, 1] as const) {
          if (record.runs[side].status === "archived") continue;
          const agent = await ports.observe(record.runs[side]);
          const checkout = await ports.snapshot(record.runs[side].workspaceId);
          read();
          record = updateRun(record, side, {
            status: agent.status,
            reviewedHead: agent.busy ? null : checkout.head,
          });
        }
        write();
        let phase: Comparison["phase"] = "running";
        if (record.phase === "integrated") phase = "integrated";
        else if (record.runs.every((run) => runSettled(run.status))) phase = "review";
        await save({ ...record, phase });
      }),
    stop: (id: string, side: 0 | 1) =>
      operation(async () => {
        write();
        const record = find(id);
        await ports.stop(record.runs[side]);
      }),
    use: (id: string, side: 0 | 1, confirmed: boolean) =>
      operation(async () => {
        write();
        if (!confirmed) throw new Error("COMPARE_CONFIRMATION_REQUIRED");
        let record = find(id);
        const agents = [await ports.observe(record.runs[0]), await ports.observe(record.runs[1])];
        const source = await ports.snapshot(record.runs[side].workspaceId);
        const target = await ports.snapshot(scope.workspaceId);
        write();
        const reason = integrationGuard(record, side, target, source, agents);
        if (reason) throw new Error(reason);
        record = { ...record, phase: "integrating", selected: side };
        await save(record);
        write();
        try {
          await ports.integrate(record.runs[side], record.targetBranch);
          await save({ ...record, phase: "integrated" });
        } catch (error) {
          await save({ ...record, phase: "unknown" });
          throw error;
        }
      }),
    archiveOther: (id: string, confirmed: boolean) =>
      operation(async () => {
        write();
        const record = find(id);
        if (!confirmed || record.phase !== "integrated" || record.selected === null)
          throw new Error("COMPARE_CONFIRMATION_REQUIRED");
        const other = record.selected === 0 ? 1 : 0;
        const run = record.runs[other];
        if (run.status === "archived") throw new Error("COMPARE_ALREADY_ARCHIVED");
        const agent = await ports.observe(run);
        write();
        if (agent.busy || !runSettled(agent.status)) throw new Error("COMPARE_RUNS_ACTIVE");
        await ports.archive(run);
        await save(updateRun(record, other, { status: "archived" }));
      }),
  };
}
