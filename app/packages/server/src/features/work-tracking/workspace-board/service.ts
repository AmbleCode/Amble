import { randomUUID } from "node:crypto";
import {
  WORKSPACE_BOARD_COMMENT_MAX,
  WORKSPACE_BOARD_INITIAL_REVISION,
  WORKSPACE_BOARD_MAX_CARDS,
  WORKSPACE_BOARD_MAX_COLUMNS,
  WORKSPACE_BOARD_PROTOCOL_VERSION,
  WorkspaceBoardCardActivitySchema,
  WorkspaceBoardRequestSchema,
  WorkspaceBoardResultSchema,
  workspaceBoardColumnId,
  workspaceBoardColumnNameKey,
  workspaceBoardDefaultColumns,
  normalizeWorkspaceBoardColumnName,
  type WorkspaceBoardAction,
  type WorkspaceBoardCard,
  type WorkspaceBoardCardActivity,
  type WorkspaceBoardColumn,
  type WorkspaceBoardErrorCode,
  type WorkspaceBoardLocalTask,
  type WorkspaceBoardResult,
  type WorkspaceBoardSnapshot,
} from "@getpaseo/protocol/workspace-board";
import { redactSensitive } from "../../agent-learning/git-history-skills/index.js";
import {
  WorkspaceBoardStorageError,
  WorkspaceBoardStore,
  createWorkspaceBoardRevision,
  type StoredWorkspaceBoard,
} from "./store.js";

/** The existing workspace-directory authority, adapted by the bootstrap owner. */
export interface WorkspaceBoardWorkspace {
  workspaceId: string;
  projectId: string;
  archivedAt?: string | null;
}
export interface WorkspaceBoardWorkspaceSource {
  listProject(projectId: string): Promise<readonly WorkspaceBoardWorkspace[]>;
  get(workspaceId: string): Promise<WorkspaceBoardWorkspace | null>;
}

/**
 * Session-scoped authority. Every assertion must read current grants, not a
 * snapshot taken when the socket connected, and must reject app-only viewers.
 */
export interface WorkspaceBoardAuthority {
  callerId: string;
  assertDeveloper(): void | Promise<void>;
  assertProject(projectId: string): void | Promise<void>;
  assertWorkspace(workspaceId: string, projectId: string): void | Promise<void>;
  /**
   * Final current-state fence supplied by production. It must reject a revoked
   * session, grant or workspace after the last await and before persistence or an
   * outgoing snapshot. It is never cached as a boolean.
   */
  assertCurrent?(projectId: string, workspaceId?: string): void;
  signal?: AbortSignal;
}

/**
 * COMPAT(workspaceBoardCardActivity): added with the card-activity change, remove after 2027-06-30.
 * Live work state for one card. The board module never runs git, forge or provider
 * calls itself; the host adapts its existing owners to this port. Fields mirror the
 * wire shape minus identity.
 */
export type WorkspaceBoardCardActivityReading = Omit<
  WorkspaceBoardCardActivity,
  "workspaceId" | "state"
>;
export interface WorkspaceBoardCardActivityPort {
  read(input: {
    projectId: string;
    workspaceId: string;
    signal: AbortSignal;
  }): Promise<WorkspaceBoardCardActivityReading | null | undefined>;
}

export const WORKSPACE_BOARD_CARD_ACTIVITY_TIMEOUT_MS = 1_500;
const CARD_ACTIVITY_CONCURRENCY = 8;

/** In-memory fake for tests and local wiring. Unknown workspaces read as no activity. */
export function createInMemoryCardActivityPort(
  initial: Record<string, WorkspaceBoardCardActivityReading | Error> = {},
): WorkspaceBoardCardActivityPort & {
  set(workspaceId: string, value: WorkspaceBoardCardActivityReading | Error): void;
  readonly reads: string[];
} {
  const entries = new Map(Object.entries(initial));
  const reads: string[] = [];
  return {
    reads,
    set(workspaceId, value) {
      entries.set(workspaceId, value);
    },
    async read({ workspaceId }) {
      reads.push(workspaceId);
      const value = entries.get(workspaceId);
      if (value instanceof Error) throw value;
      return value ? structuredClone(value) : null;
    },
  };
}

export interface WorkspaceBoardServiceOptions {
  hostHome: string;
  workspaces: WorkspaceBoardWorkspaceSource;
  store?: WorkspaceBoardStore;
  now?: () => Date;
  /** Optional live activity source. Consulted only for `includeCardActivity` requests. */
  cardActivity?: WorkspaceBoardCardActivityPort;
  /** Per-card read budget. A slower read marks only that card unavailable. */
  cardActivityTimeoutMs?: number;
}

export class WorkspaceBoardFailure extends Error {
  constructor(
    public readonly code: WorkspaceBoardErrorCode,
    message: string,
    public readonly snapshot?: WorkspaceBoardSnapshot,
  ) {
    super(message);
    this.name = "WorkspaceBoardFailure";
  }
}

const MAX_MESSAGE = 1_024;
const MESSAGE = {
  denied: "This session does not have access to that workspace board.",
  invalid: "Check the board name, status or workspace and try again.",
  workspaceMissing: "That workspace is not available in this project.",
  conflict: "This board changed. Review the latest columns before trying again.",
  columnInUse:
    "This status still contains tasks or workspaces. Choose another status to move them to before deleting it.",
  unavailable: "Workspace boards could not be loaded on this computer.",
};

export function createWorkspaceBoardService(options: WorkspaceBoardServiceOptions) {
  const store = options.store ?? new WorkspaceBoardStore(options.hostHome);
  const now = options.now ?? (() => new Date());
  const cardActivityTimeoutMs =
    options.cardActivityTimeoutMs ?? WORKSPACE_BOARD_CARD_ACTIVITY_TIMEOUT_MS;
  let tail: Promise<unknown> = Promise.resolve();

  function exclusive<T>(run: () => Promise<T>): Promise<T> {
    const result = tail.then(run, run);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async function boardSnapshot(
    projectId: string,
    board: StoredWorkspaceBoard,
    includeLocalTasks = false,
  ): Promise<WorkspaceBoardSnapshot> {
    const workspaces = await options.workspaces.listProject(projectId);
    const active = new Set(
      workspaces
        .filter((workspace) => workspace.projectId === projectId && !workspace.archivedAt)
        .map((workspace) => workspace.workspaceId),
    );
    const columnIndex = new Map(board.columns.map((column, index) => [column.id, index]));
    const cards = board.cards
      .filter((card) => active.has(card.workspaceId))
      .sort((left, right) => {
        // Unassigned cards (null column) lead the snapshot; the client renders them
        // in its synthetic Unassigned lane.
        const byColumn =
          (left.columnId === null ? -1 : (columnIndex.get(left.columnId) ?? 0)) -
          (right.columnId === null ? -1 : (columnIndex.get(right.columnId) ?? 0));
        return (
          byColumn || left.rank - right.rank || left.workspaceId.localeCompare(right.workspaceId)
        );
      })
      .map(cloneCard);
    return {
      version: WORKSPACE_BOARD_PROTOCOL_VERSION,
      projectId,
      revision: board.revision,
      columns: board.columns.map(cloneColumn),
      cards,
      updatedAt: board.updatedAt,
      ...(includeLocalTasks
        ? {
            localTasksAvailable: true,
            // A moved/archived workspace never removes its task. Only the outgoing
            // link is cleared; retained planning data belongs to this project.
            localTasks: board.localTasks.map((task) => ({
              ...task,
              workspaceId:
                task.workspaceId && active.has(task.workspaceId) ? task.workspaceId : null,
            })),
          }
        : {}),
    };
  }

  function currentBoard(projectId: string): StoredWorkspaceBoard {
    return (
      store.get(projectId) ?? {
        projectId,
        revision: WORKSPACE_BOARD_INITIAL_REVISION,
        columns: workspaceBoardDefaultColumns(),
        cards: [],
        localTasks: [],
        updatedAt: now().toISOString(),
      }
    );
  }

  /**
   * Current authority after every await. `assertCurrent` is the final fence before
   * a write or an outgoing project response; it is not a cached grant snapshot.
   */
  async function revalidate(
    authority: WorkspaceBoardAuthority,
    projectId: string,
    workspaceId?: string,
  ): Promise<void> {
    try {
      authority.signal?.throwIfAborted();
      await authority.assertDeveloper();
      await authority.assertProject(projectId);
      if (workspaceId) await authority.assertWorkspace(workspaceId, projectId);
      authority.assertCurrent?.(projectId, workspaceId);
      authority.signal?.throwIfAborted();
    } catch {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_DENIED", MESSAGE.denied);
    }
  }

  async function assertProject(authority: WorkspaceBoardAuthority, projectId: string) {
    await revalidate(authority, projectId);
  }

  async function assertWorkspace(
    authority: WorkspaceBoardAuthority,
    workspaceId: string,
    projectId: string,
  ): Promise<WorkspaceBoardWorkspace> {
    await revalidate(authority, projectId, workspaceId);
    const workspace = await options.workspaces.get(workspaceId);
    if (!workspace || workspace.projectId !== projectId || workspace.archivedAt) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_NOT_FOUND", MESSAGE.workspaceMissing);
    }
    // The directory read may await a registry refresh; a revocation during that
    // read must not lend this workspace to the caller.
    await revalidate(authority, projectId, workspaceId);
    return workspace;
  }

  function snapshotOf(result: WorkspaceBoardResult): WorkspaceBoardSnapshot | null {
    if (result.kind === "snapshot" || result.kind === "updated") return result.snapshot;
    if (result.kind === "error") return result.snapshot ?? null;
    return null;
  }

  function withSnapshot(
    result: WorkspaceBoardResult,
    nextSnapshot: WorkspaceBoardSnapshot,
  ): WorkspaceBoardResult {
    if (result.kind === "snapshot" || result.kind === "updated") {
      return { ...result, snapshot: nextSnapshot };
    }
    if (result.kind === "error" && result.snapshot) {
      return { ...result, snapshot: nextSnapshot };
    }
    return result;
  }

  /**
   * The card list was captured before the final project await. Re-read membership
   * so a workspace archived/moved meanwhile cannot leak as a card. This is a
   * filter, not a new board revision; the final `assertCurrent` fence follows.
   */
  async function filterOutgoingSnapshot(
    result: WorkspaceBoardResult,
    projectId: string,
    workspaceId?: string,
    authority?: WorkspaceBoardAuthority,
  ): Promise<WorkspaceBoardResult> {
    const currentSnapshot = snapshotOf(result);
    if (!currentSnapshot) return result;
    const currentWorkspaces = await options.workspaces.listProject(projectId);
    const active = new Set(
      currentWorkspaces
        .filter((workspace) => workspace.projectId === projectId && !workspace.archivedAt)
        .map((workspace) => workspace.workspaceId),
    );
    if (workspaceId && !active.has(workspaceId)) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_NOT_FOUND", MESSAGE.workspaceMissing);
    }
    const cards = currentSnapshot.cards.filter((card) => active.has(card.workspaceId));
    const authorizedLinks = new Map<string, boolean>();
    if (authority && currentSnapshot.localTasks) {
      for (const task of currentSnapshot.localTasks) {
        if (
          !task.workspaceId ||
          !active.has(task.workspaceId) ||
          authorizedLinks.has(task.workspaceId)
        )
          continue;
        try {
          await authority.assertWorkspace(task.workspaceId, projectId);
          authorizedLinks.set(task.workspaceId, true);
        } catch {
          authorizedLinks.set(task.workspaceId, false);
          // The local task remains accessible through its project; its optional
          // workspace link must not expose a workspace outside current grants.
        }
      }
    }
    const localTasks = currentSnapshot.localTasks?.map((task) => ({
      ...task,
      workspaceId:
        task.workspaceId && authorizedLinks.get(task.workspaceId) === true
          ? task.workspaceId
          : null,
    }));
    return withSnapshot(result, {
      ...currentSnapshot,
      cards,
      ...(localTasks ? { localTasks } : {}),
    });
  }

  async function readCardActivity(
    port: WorkspaceBoardCardActivityPort,
    projectId: string,
    workspaceId: string,
    parent?: AbortSignal,
  ): Promise<WorkspaceBoardCardActivity> {
    const unavailable: WorkspaceBoardCardActivity = { workspaceId, state: "unavailable" };
    const controller = new AbortController();
    const abort = () => controller.abort();
    parent?.addEventListener("abort", abort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => resolve("timeout"), cardActivityTimeoutMs);
      });
      const reading = await Promise.race([
        port.read({ projectId, workspaceId, signal: controller.signal }),
        timeout,
      ]);
      if (reading === "timeout") {
        controller.abort();
        return unavailable;
      }
      const parsed = WorkspaceBoardCardActivitySchema.safeParse({
        ...reading,
        workspaceId,
        state: "available",
      });
      return parsed.success ? parsed.data : unavailable;
    } catch {
      return unavailable;
    } finally {
      if (timer) clearTimeout(timer);
      parent?.removeEventListener("abort", abort);
    }
  }

  /**
   * Adds live activity to an outgoing copy only. Nothing here reads or writes the
   * stored board, and a failing port never fails the snapshot.
   */
  async function attachCardActivity(
    result: WorkspaceBoardResult,
    authority: WorkspaceBoardAuthority,
  ): Promise<WorkspaceBoardResult> {
    const port = options.cardActivity;
    const snapshot = snapshotOf(result);
    if (!port || !snapshot) return result;
    const ids = snapshot.cards.map((card) => card.workspaceId);
    const activity: WorkspaceBoardCardActivity[] = [];
    for (let start = 0; start < ids.length; start += CARD_ACTIVITY_CONCURRENCY) {
      const batch = ids.slice(start, start + CARD_ACTIVITY_CONCURRENCY);
      activity.push(
        ...(await Promise.all(
          batch.map((id) => readCardActivity(port, snapshot.projectId, id, authority.signal)),
        )),
      );
    }
    return withSnapshot(result, { ...snapshot, cardActivity: activity });
  }

  /** Reads can await; drop activity for any card a later fence removed. */
  function pruneCardActivity(result: WorkspaceBoardResult): WorkspaceBoardResult {
    const snapshot = snapshotOf(result);
    if (!snapshot?.cardActivity) return result;
    const ids = new Set(snapshot.cards.map((card) => card.workspaceId));
    return withSnapshot(result, {
      ...snapshot,
      cardActivity: snapshot.cardActivity.filter((entry) => ids.has(entry.workspaceId)),
    });
  }

  function filterCurrentWorkspaceReferences(
    result: WorkspaceBoardResult,
    authority: WorkspaceBoardAuthority,
    projectId: string,
  ): WorkspaceBoardResult {
    const snapshot = snapshotOf(result);
    if (!snapshot) return result;
    // Local-task link checks add awaits after the directory read. Recheck old
    // workspace cards too, so their notes cannot survive a move/revocation in
    // that gap. No await follows these synchronous fences.
    const cards = snapshot.cards.filter((card) => {
      try {
        authority.assertCurrent?.(projectId, card.workspaceId);
        return true;
      } catch {
        return false;
      }
    });
    const localTasks = snapshot.localTasks?.map((task) => {
      if (!task.workspaceId) return task;
      try {
        authority.assertCurrent?.(projectId, task.workspaceId);
        return task;
      } catch {
        return { ...task, workspaceId: null };
      }
    });
    return withSnapshot(result, { ...snapshot, cards, ...(localTasks ? { localTasks } : {}) });
  }

  async function checkRevision(
    projectId: string,
    expectedRevision: string,
    includeLocalTasks: boolean,
  ): Promise<StoredWorkspaceBoard> {
    const board = currentBoard(projectId);
    if (board.revision !== expectedRevision) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_CONFLICT",
        MESSAGE.conflict,
        await boardSnapshot(projectId, board, includeLocalTasks),
      );
    }
    return board;
  }

  async function execute(
    request: { requestId: string; action: WorkspaceBoardAction },
    authority: WorkspaceBoardAuthority,
  ): Promise<WorkspaceBoardResult> {
    const action = request.action;
    const includeLocalTasks =
      action.includeLocalTasks === true ||
      action.op === "createLocalTask" ||
      action.op === "updateLocalTask" ||
      action.op === "deleteLocalTask";
    if (action.op === "snapshot") {
      return runSnapshot(action, authority);
    }
    await assertProject(authority, action.projectId);
    const board = await checkRevision(action.projectId, action.expectedRevision, includeLocalTasks);
    const view = (next: StoredWorkspaceBoard) =>
      boardSnapshot(action.projectId, next, includeLocalTasks);

    if (
      action.op === "createLocalTask" ||
      action.op === "updateLocalTask" ||
      action.op === "deleteLocalTask"
    ) {
      return runLocalTask(action, authority, board, view);
    }
    if (action.op === "setCard") return runSetCard(action, authority, board, view);
    if (action.op === "addColumn") return runAddColumn(action, authority, board, view);
    if (action.op === "renameColumn") return runRenameColumn(action, authority, board, view);
    if (action.op === "moveColumn") return runMoveColumn(action, authority, board, view);
    if (action.op === "deleteColumn") return runDeleteColumn(action, authority, board, view);
    throw new WorkspaceBoardFailure("WORKSPACE_BOARD_INVALID", MESSAGE.invalid);
  }

  async function runSnapshot(
    action: Extract<WorkspaceBoardAction, { op: "snapshot" }>,
    authority: WorkspaceBoardAuthority,
  ): Promise<WorkspaceBoardResult> {
    await assertProject(authority, action.projectId);
    const view = await boardSnapshot(
      action.projectId,
      currentBoard(action.projectId),
      action.includeLocalTasks === true,
    );
    authority.signal?.throwIfAborted();
    return { kind: "snapshot", snapshot: view };
  }

  async function runLocalTask(
    action: Extract<
      WorkspaceBoardAction,
      { op: "createLocalTask" | "updateLocalTask" | "deleteLocalTask" }
    >,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    if (action.op === "createLocalTask") return runCreateLocalTask(action, authority, board, view);
    const existing = board.localTasks.find((task) => task.id === action.taskId);
    if (!existing) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_NOT_FOUND",
        "That local task no longer exists. Refresh the board.",
      );
    }
    if (action.op === "deleteLocalTask") {
      const next = commit(
        authority,
        action.projectId,
        board.columns,
        board.cards,
        board.localTasks.filter((task) => task.id !== action.taskId),
      );
      return { kind: "updated", snapshot: await view(next), reassigned: 0 };
    }
    return runUpdateLocalTask(action, authority, board, view, existing);
  }

  async function runCreateLocalTask(
    action: Extract<WorkspaceBoardAction, { op: "createLocalTask" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    if (board.cards.length + board.localTasks.length >= WORKSPACE_BOARD_MAX_CARDS) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_INVALID", "This board is full.");
    }
    requireLocalTaskColumn(board, action.columnId);
    const timestamp = now().toISOString();
    return persistLocalTask(
      authority,
      board,
      {
        id: randomUUID(),
        title: redactSensitive(action.title),
        description: redactSensitive(action.description ?? ""),
        columnId: action.columnId,
        rank: action.rank ?? WORKSPACE_BOARD_MAX_CARDS,
        workspaceId: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
      view,
    );
  }

  function requireLocalTaskColumn(board: StoredWorkspaceBoard, columnId: string | null): void {
    if (columnId !== null && !board.columns.some((column) => column.id === columnId)) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "That status no longer exists. Choose another status.",
      );
    }
  }

  async function runUpdateLocalTask(
    action: Extract<WorkspaceBoardAction, { op: "updateLocalTask" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
    existing: WorkspaceBoardLocalTask,
  ): Promise<WorkspaceBoardResult> {
    const columnId = action.columnId === undefined ? existing.columnId : action.columnId;
    requireLocalTaskColumn(board, columnId);
    // Linking is explicit and uses the same live workspace checks as a workspace
    // card. Editing an unlinked task requires only the project grant.
    if (action.workspaceId) {
      await assertWorkspace(authority, action.workspaceId, action.projectId);
    }
    const timestamp = now().toISOString();
    const task: WorkspaceBoardLocalTask = {
      id: existing.id,
      title: action.title === undefined ? existing.title : redactSensitive(action.title),
      description:
        action.description === undefined
          ? existing.description
          : redactSensitive(action.description),
      columnId,
      rank:
        action.rank ?? (existing.columnId === columnId ? existing.rank : WORKSPACE_BOARD_MAX_CARDS),
      workspaceId: action.workspaceId === undefined ? existing.workspaceId : action.workspaceId,
      createdAt: existing.createdAt,
      updatedAt: timestamp,
    };
    return persistLocalTask(authority, board, task, view, action.workspaceId ?? undefined);
  }

  async function persistLocalTask(
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    task: WorkspaceBoardLocalTask,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
    workspaceId?: string,
  ): Promise<WorkspaceBoardResult> {
    const localTasks = placeLocalTask(
      board.localTasks.filter((candidate) => candidate.id !== task.id),
      task,
    );
    const next = commit(
      authority,
      board.projectId,
      board.columns,
      board.cards,
      localTasks,
      workspaceId,
    );
    return { kind: "updated", snapshot: await view(next), reassigned: 0 };
  }

  async function runSetCard(
    action: Extract<WorkspaceBoardAction, { op: "setCard" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    await assertWorkspace(authority, action.workspaceId, action.projectId);
    const column = board.columns.find((candidate) => candidate.id === action.columnId);
    if (action.columnId !== null && !column) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "That status no longer exists. Choose another status.",
      );
    }
    const atLimit =
      board.cards.length + board.localTasks.length >= WORKSPACE_BOARD_MAX_CARDS &&
      !board.cards.some((card) => card.workspaceId === action.workspaceId);
    if (atLimit) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_INVALID", "This board is full.");
    }
    const existing = board.cards.find((card) => card.workspaceId === action.workspaceId);
    const progressComment =
      action.progressComment === undefined
        ? (existing?.progressComment ?? "")
        : redactSensitive(action.progressComment).slice(0, WORKSPACE_BOARD_COMMENT_MAX);
    const cards = placeCard(
      board.cards.filter((card) => card.workspaceId !== action.workspaceId),
      {
        workspaceId: action.workspaceId,
        columnId: action.columnId,
        rank: action.rank ?? Number.MAX_SAFE_INTEGER,
        progressComment,
        updatedAt: now().toISOString(),
      },
    );
    const next = commit(
      authority,
      action.projectId,
      board.columns,
      cards,
      board.localTasks,
      action.workspaceId,
    );
    return { kind: "updated", snapshot: await view(next), reassigned: 0 };
  }

  async function runAddColumn(
    action: Extract<WorkspaceBoardAction, { op: "addColumn" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    if (board.columns.length >= WORKSPACE_BOARD_MAX_COLUMNS) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "This board has the maximum number of statuses.",
      );
    }
    const name = requireName(action.name);
    const duplicate = board.columns.some(
      (column) => workspaceBoardColumnNameKey(column.name) === workspaceBoardColumnNameKey(name),
    );
    if (duplicate) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "A status with that name already exists.",
      );
    }
    const column: WorkspaceBoardColumn = {
      id: workspaceBoardColumnId(
        name,
        board.columns.map((candidate) => candidate.id),
      ),
      name,
      color:
        action.color ??
        (["neutral", "blue", "sky", "violet", "amber", "emerald", "rose", "indigo"] as const)[
          board.columns.length % 8
        ]!,
    };
    const next = commit(
      authority,
      action.projectId,
      [...board.columns, column],
      board.cards,
      board.localTasks,
    );
    return { kind: "updated", snapshot: await view(next), reassigned: 0 };
  }

  async function runRenameColumn(
    action: Extract<WorkspaceBoardAction, { op: "renameColumn" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    const existing = board.columns.find((column) => column.id === action.columnId);
    if (!existing) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_NOT_FOUND", "That status no longer exists.");
    }
    const name = requireName(action.name);
    const duplicate = board.columns.some(
      (column) =>
        column.id !== action.columnId &&
        workspaceBoardColumnNameKey(column.name) === workspaceBoardColumnNameKey(name),
    );
    if (duplicate) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "A status with that name already exists.",
      );
    }
    const columns = board.columns.map((column) =>
      column.id === action.columnId ? { id: column.id, name, color: column.color } : column,
    );
    const next = commit(authority, action.projectId, columns, board.cards, board.localTasks);
    return { kind: "updated", snapshot: await view(next), reassigned: 0 };
  }

  async function runMoveColumn(
    action: Extract<WorkspaceBoardAction, { op: "moveColumn" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    const index = board.columns.findIndex((column) => column.id === action.columnId);
    if (index === -1) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_NOT_FOUND", "That status no longer exists.");
    }
    const target = Math.min(action.toIndex, board.columns.length - 1);
    if (index === target) {
      return { kind: "updated", snapshot: await view(board), reassigned: 0 };
    }
    const columns = [...board.columns];
    const [moved] = columns.splice(index, 1);
    columns.splice(target, 0, moved!);
    const next = commit(authority, action.projectId, columns, board.cards, board.localTasks);
    return { kind: "updated", snapshot: await view(next), reassigned: 0 };
  }

  async function runDeleteColumn(
    action: Extract<WorkspaceBoardAction, { op: "deleteColumn" }>,
    authority: WorkspaceBoardAuthority,
    board: StoredWorkspaceBoard,
    view: (next: StoredWorkspaceBoard) => Promise<WorkspaceBoardSnapshot>,
  ): Promise<WorkspaceBoardResult> {
    const index = board.columns.findIndex((column) => column.id === action.columnId);
    if (index === -1) {
      throw new WorkspaceBoardFailure("WORKSPACE_BOARD_NOT_FOUND", "That status no longer exists.");
    }
    if (board.columns.length <= 1) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "A board needs at least one status.",
      );
    }
    const affected = board.cards.filter((card) => card.columnId === action.columnId);
    const affectedTasks = board.localTasks.filter((task) => task.columnId === action.columnId);
    const target = action.reassignTo
      ? board.columns.find((column) => column.id === action.reassignTo)
      : undefined;
    if (affected.length + affectedTasks.length > 0 && (!target || target.id === action.columnId)) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_COLUMN_IN_USE",
        MESSAGE.columnInUse,
        await view(board),
      );
    }
    if (action.reassignTo && (!target || target.id === action.columnId)) {
      throw new WorkspaceBoardFailure(
        "WORKSPACE_BOARD_INVALID",
        "Choose another status for these tasks and workspaces.",
      );
    }
    const columns = board.columns.filter((column) => column.id !== action.columnId);
    const cards =
      affected.length > 0
        ? reorderCards(
            board.cards.map((card) =>
              card.columnId === action.columnId
                ? {
                    workspaceId: card.workspaceId,
                    columnId: action.reassignTo!,
                    rank: card.rank,
                    progressComment: card.progressComment,
                    updatedAt: now().toISOString(),
                  }
                : card,
            ),
          )
        : board.cards;
    const localTasks = reassignLocalTasks(
      board.localTasks,
      action.columnId,
      action.reassignTo,
      now().toISOString(),
    );
    const next = commit(authority, action.projectId, columns, cards, localTasks);
    return {
      kind: "updated",
      snapshot: await view(next),
      reassigned: affected.length + affectedTasks.length,
    };
  }

  function commit(
    authority: WorkspaceBoardAuthority,
    projectId: string,
    columns: WorkspaceBoardColumn[],
    cards: WorkspaceBoardCard[],
    localTasks: WorkspaceBoardLocalTask[],
    workspaceId?: string,
  ): StoredWorkspaceBoard {
    // Final synchronous fence: no revocation can slip in between this check and
    // the store write, and an aborted session never persists.
    authority.signal?.throwIfAborted();
    authority.assertCurrent?.(projectId, workspaceId);
    const next: StoredWorkspaceBoard = {
      projectId,
      revision: createWorkspaceBoardRevision(),
      columns,
      cards: reorderCards(cards),
      localTasks: reorderLocalTasks(localTasks),
      updatedAt: now().toISOString(),
    };
    store.save(next);
    return next;
  }

  /** Final fences, then activity (which awaits), then the fences again. */
  async function finalizeOutgoing(
    result: WorkspaceBoardResult,
    action: WorkspaceBoardAction,
    authority: WorkspaceBoardAuthority,
    projectId: string,
    workspaceId?: string,
  ): Promise<WorkspaceBoardResult> {
    const filtered = await filterOutgoingSnapshot(result, projectId, workspaceId, authority);
    // Refresh, workspace deletion and some conflict errors complete after
    // an await. Recheck before any project data leaves the host.
    await revalidate(authority, projectId, workspaceId);
    const current = filterCurrentWorkspaceReferences(filtered, authority, projectId);
    if (!options.cardActivity || action.includeCardActivity !== true) return current;
    const withActivity = await attachCardActivity(current, authority);
    await revalidate(authority, projectId, workspaceId);
    return pruneCardActivity(filterCurrentWorkspaceReferences(withActivity, authority, projectId));
  }

  return {
    cardActivityAvailable: Boolean(options.cardActivity),
    async handle(
      input: unknown,
      authority: WorkspaceBoardAuthority,
    ): Promise<WorkspaceBoardResult> {
      // Authority precedes parsing so malformed input cannot distinguish projects.
      try {
        await authority.assertDeveloper();
      } catch {
        return { kind: "error", code: "WORKSPACE_BOARD_DENIED", message: MESSAGE.denied };
      }
      const parsed = WorkspaceBoardRequestSchema.safeParse(input);
      if (!parsed.success) {
        return { kind: "error", code: "WORKSPACE_BOARD_INVALID", message: MESSAGE.invalid };
      }
      return exclusive(async () => {
        const action = parsed.data.action;
        const projectId = action.projectId;
        const workspaceId = "workspaceId" in action ? (action.workspaceId ?? undefined) : undefined;
        const denied = {
          kind: "error" as const,
          code: "WORKSPACE_BOARD_DENIED" as const,
          message: MESSAGE.denied,
        };
        try {
          const result = await execute(parsed.data, authority);
          const validated = WorkspaceBoardResultSchema.parse(result);
          return await finalizeOutgoing(validated, action, authority, projectId, workspaceId);
        } catch (error) {
          if (error instanceof WorkspaceBoardFailure) {
            try {
              const failure: WorkspaceBoardResult = {
                kind: "error",
                code: error.code,
                message: bound(error.message),
                ...(error.snapshot ? { snapshot: error.snapshot } : {}),
              };
              return await finalizeOutgoing(failure, action, authority, projectId, workspaceId);
            } catch {
              return denied;
            }
          }
          if (error instanceof WorkspaceBoardStorageError) {
            try {
              await revalidate(authority, projectId, workspaceId);
            } catch {
              return denied;
            }
            return {
              kind: "error" as const,
              code: "WORKSPACE_BOARD_UNAVAILABLE" as const,
              message: bound(error.message),
            };
          }
          try {
            await revalidate(authority, projectId, workspaceId);
          } catch {
            return denied;
          }
          return {
            kind: "error" as const,
            code: "WORKSPACE_BOARD_UNAVAILABLE" as const,
            message: MESSAGE.unavailable,
          };
        }
      });
    },
  };
}
export type WorkspaceBoardService = ReturnType<typeof createWorkspaceBoardService>;

function requireName(raw: string): string {
  const name = normalizeWorkspaceBoardColumnName(raw);
  if (!name) throw new WorkspaceBoardFailure("WORKSPACE_BOARD_INVALID", "Enter a status name.");
  return name;
}

/** Preserve the array's per-column order; ranks are derived, never trusted ordering. */
function reorderCards(cards: readonly WorkspaceBoardCard[]): WorkspaceBoardCard[] {
  const seen = new Map<string | null, number>();
  return cards.map((card) => {
    const rank = seen.get(card.columnId) ?? 0;
    seen.set(card.columnId, rank + 1);
    return {
      workspaceId: card.workspaceId,
      columnId: card.columnId,
      rank,
      progressComment: card.progressComment,
      updatedAt: card.updatedAt,
    };
  });
}

function placeCard(
  cards: readonly WorkspaceBoardCard[],
  card: WorkspaceBoardCard,
): WorkspaceBoardCard[] {
  const next = [...cards];
  const target = next
    .map((candidate, index) => ({ candidate, index }))
    .filter(({ candidate }) => candidate.columnId === card.columnId);
  const bounded = Math.min(card.rank, target.length);
  let insertAt = next.length;
  if (target.length > 0) {
    insertAt =
      bounded >= target.length ? target[target.length - 1]!.index + 1 : target[bounded]!.index;
  }
  next.splice(insertAt, 0, card);
  return reorderCards(next);
}

function reorderLocalTasks(tasks: readonly WorkspaceBoardLocalTask[]): WorkspaceBoardLocalTask[] {
  const seen = new Map<string | null, number>();
  return tasks.map((task) => {
    const rank = seen.get(task.columnId) ?? 0;
    seen.set(task.columnId, rank + 1);
    return { ...task, rank };
  });
}

function placeLocalTask(
  tasks: readonly WorkspaceBoardLocalTask[],
  task: WorkspaceBoardLocalTask,
): WorkspaceBoardLocalTask[] {
  const next = [...tasks];
  const target = next
    .map((candidate, index) => ({ candidate, index }))
    .filter(({ candidate }) => candidate.columnId === task.columnId);
  const bounded = Math.min(task.rank, target.length);
  let insertAt = next.length;
  if (target.length > 0) {
    insertAt =
      bounded >= target.length ? target[target.length - 1]!.index + 1 : target[bounded]!.index;
  }
  next.splice(insertAt, 0, task);
  return reorderLocalTasks(next);
}

function reassignLocalTasks(
  tasks: readonly WorkspaceBoardLocalTask[],
  columnId: string,
  reassignTo: string | undefined,
  timestamp: string,
): WorkspaceBoardLocalTask[] {
  if (!reassignTo) return tasks.map((task) => ({ ...task }));
  const next = tasks.filter((task) => task.columnId !== columnId);
  // Append moved tasks after the target lane's existing tasks, preserving both orders.
  for (const localTask of tasks.filter((candidate) => candidate.columnId === columnId)) {
    next.push({ ...localTask, columnId: reassignTo, updatedAt: timestamp });
  }
  return reorderLocalTasks(next);
}

function bound(value: string, max = MAX_MESSAGE): string {
  const text = value.trim();
  if (!text) return MESSAGE.invalid;
  return Array.from(text).slice(0, max).join("");
}
function cloneCard(card: WorkspaceBoardCard): WorkspaceBoardCard {
  return {
    workspaceId: card.workspaceId,
    columnId: card.columnId,
    rank: card.rank,
    progressComment: card.progressComment,
    updatedAt: card.updatedAt,
  };
}
function cloneColumn(column: WorkspaceBoardColumn): WorkspaceBoardColumn {
  return { id: column.id, name: column.name, color: column.color };
}
