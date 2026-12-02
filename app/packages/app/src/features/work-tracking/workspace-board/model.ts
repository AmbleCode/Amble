import {
  WORKSPACE_BOARD_COMMENT_MAX,
  WorkspaceBoardActionSchema,
  type WorkspaceBoardAction,
  type WorkspaceBoardCard,
  type WorkspaceBoardColumn,
  type WorkspaceBoardErrorCode,
  type WorkspaceBoardRequest,
  type WorkspaceBoardResult,
  type WorkspaceBoardSnapshot,
  type WorkspaceBoardLocalTask,
} from "@getpaseo/protocol/workspace-board";

export interface WorkspaceBoardPorts {
  /** Selected host transport. A reconnect may replace it; a different host may not. */
  request(request: WorkspaceBoardRequest): Promise<WorkspaceBoardResult>;
  supports(): boolean;
  supportsLocalTasks?(): boolean;
  /** COMPAT(workspaceBoardCardActivity): host capability; remove after 2027-06-30. */
  supportsCardActivity?(): boolean;
  authorized?(): boolean;
  authorityKey?(): string;
  newRequestId(): string;
  /** Required only for local-task deletion review. */
  review?(input: { title: string; message: string }): Promise<boolean>;
}

export interface WorkspaceBoardDraftState {
  commentDrafts: Readonly<Record<string, string>>;
  columnDrafts: Readonly<Record<string, string>>;
}

export interface WorkspaceBoardState {
  status: "loading" | "ready" | "failed" | "unavailable";
  projectId: string;
  /** A hidden panel may keep drafts, but may not dispatch after an await. */
  active: boolean;
  snapshot: WorkspaceBoardSnapshot | null;
  pending: string | null;
  error: string | null;
  errorCode: WorkspaceBoardErrorCode | null;
  notice: string | null;
  draftVersion: number;
  taskEditor: WorkspaceTaskEditor;
  search: string;
  presentation: "board" | "list" | "graph";
}

export interface WorkspaceTaskEditor {
  open: boolean;
  taskId: string | null;
  title: string;
  description: string;
  columnId: string | null;
  workspaceId: string | null;
}
const emptyTaskEditor = (): WorkspaceTaskEditor => ({
  open: false,
  taskId: null,
  title: "",
  description: "",
  columnId: null,
  workspaceId: null,
});

export function createWorkspaceBoardModel(ports: WorkspaceBoardPorts) {
  let port = ports;
  let state: WorkspaceBoardState = {
    status: ports.supports() ? "loading" : "unavailable",
    projectId: "",
    active: true,
    snapshot: null,
    pending: null,
    error: null,
    errorCode: null,
    notice: null,
    draftVersion: 0,
    taskEditor: emptyTaskEditor(),
    search: "",
    presentation: "board",
  };
  const taskDrafts = new Map<string, WorkspaceTaskEditor>();
  const taskEditDrafts = new Map<string, WorkspaceTaskEditor>();
  const taskDraftKey = (taskId: string | null) => JSON.stringify([state.projectId, taskId]);
  const comments = new Map<string, string>();
  const columnDrafts = new Map<string, string>();
  const listeners = new Set<() => void>();
  let closed = false;
  let scope = 0;
  let mutationSequence = 0;
  let lastAppliedMutation = 0;

  const publish = (patch: Partial<WorkspaceBoardState>, updateDrafts = false) => {
    if (closed) return;
    state = {
      ...state,
      ...patch,
      ...(updateDrafts
        ? {
            draftVersion: state.draftVersion + 1,
          }
        : {}),
    };
    for (const listener of listeners) listener();
  };
  function snapshotFor(workspaceId: string): WorkspaceBoardCard | null {
    return state.snapshot?.cards.find((card) => card.workspaceId === workspaceId) ?? null;
  }

  async function send(action: WorkspaceBoardAction): Promise<WorkspaceBoardResult> {
    const parsed = WorkspaceBoardActionSchema.safeParse({
      ...action,
      ...(port.supportsLocalTasks?.() &&
      !["createLocalTask", "updateLocalTask", "deleteLocalTask"].includes(action.op)
        ? { includeLocalTasks: true }
        : {}),
      ...(port.supportsCardActivity?.() === true ? { includeCardActivity: true } : {}),
    });
    if (!parsed.success) {
      return {
        kind: "error",
        code: "WORKSPACE_BOARD_INVALID",
        message: "Check the status name and try again.",
      };
    }
    try {
      return await port.request({
        type: "workspace_board_request",
        requestId: port.newRequestId(),
        action: parsed.data,
      });
    } catch {
      return {
        kind: "error",
        code: "WORKSPACE_BOARD_UNAVAILABLE",
        message:
          "The board could not be reached. Your drafts are retained; retry when the computer is back online.",
      };
    }
  }

  function accept(result: WorkspaceBoardResult, isCurrent: () => boolean): boolean {
    if (!isCurrent() || closed) return false;
    if (result.kind === "error") {
      publish({
        status: result.snapshot || state.snapshot ? "ready" : "failed",
        error: result.message,
        errorCode: result.code,
        ...(result.snapshot ? { snapshot: result.snapshot } : {}),
      });
      return false;
    }
    if (result.kind !== "snapshot" && result.kind !== "updated") return false;
    const current = result.snapshot;
    publish({
      status: "ready",
      snapshot: current,
      error: null,
      errorCode: null,
      notice:
        result.kind === "updated" && result.reassigned > 0
          ? `Moved ${result.reassigned} item${result.reassigned === 1 ? "" : "s"} to the selected status.`
          : state.notice,
    });
    return true;
  }

  async function run(name: string, body: () => Promise<boolean>): Promise<boolean> {
    if (closed || state.pending) return false;
    const current = scope;
    publish({ pending: name, error: null, errorCode: null, notice: null });
    let ok = false;
    try {
      ok = await body();
    } finally {
      if (current === scope && !closed) publish({ pending: null });
    }
    return ok;
  }

  const model = {
    subscribe(listener: () => void) {
      if (closed) return () => undefined;
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    getDraftState: (): WorkspaceBoardDraftState => ({
      commentDrafts: Object.fromEntries(comments),
      columnDrafts: Object.fromEntries(columnDrafts),
    }),
    setPorts(next: WorkspaceBoardPorts) {
      port = next;
    },
    close() {
      closed = true;
      scope += 1;
      listeners.clear();
      comments.clear();
      columnDrafts.clear();
      taskDrafts.clear();
      taskEditDrafts.clear();
      state = {
        ...state,
        status: "unavailable",
        projectId: "",
        active: false,
        snapshot: null,
        pending: null,
        error: null,
        errorCode: null,
        notice: null,
        draftVersion: 0,
        taskEditor: emptyTaskEditor(),
        search: "",
        presentation: "board",
      };
    },
    async load(projectId: string) {
      if (closed) return false;
      taskDrafts.set(state.projectId, state.taskEditor);
      scope += 1;
      mutationSequence += 1;
      lastAppliedMutation = mutationSequence;
      const current = scope;
      publish({
        projectId,
        status: port.supports() ? "loading" : "unavailable",
        snapshot: state.projectId === projectId ? state.snapshot : null,
        pending: "load",
        error: null,
        errorCode: null,
        notice: null,
        taskEditor: taskDrafts.get(projectId) ?? emptyTaskEditor(),
      });
      if (!projectId || !port.supports()) {
        publish({ pending: null });
        return false;
      }
      const result = await send({ op: "snapshot", projectId });
      const isCurrent = () => current === scope;
      const ok = accept(result, isCurrent);
      if (isCurrent()) publish({ pending: null });
      return ok;
    },
    refresh: () => (state.projectId ? model.load(state.projectId) : Promise.resolve(false)),
    setSearch(search: string) {
      publish({ search });
    },
    setPresentation(presentation: "board" | "list" | "graph") {
      publish({ presentation });
    },
    openNewTask(columnId: string | null = null) {
      if (!state.snapshot?.localTasksAvailable) return;
      // Reopening a closed composer preserves its input.
      taskEditDrafts.set(taskDraftKey(state.taskEditor.taskId), state.taskEditor);
      const draft =
        state.taskEditor.taskId === null
          ? state.taskEditor
          : (taskEditDrafts.get(taskDraftKey(null)) ?? emptyTaskEditor());
      publish({
        taskEditor: {
          ...draft,
          open: true,
          columnId: draft.title || draft.description ? draft.columnId : columnId,
        },
      });
    },
    editLocalTask(task: WorkspaceBoardLocalTask) {
      if (closed) return;
      const draft = state.taskEditor;
      if (draft.open && (draft.title || draft.description) && draft.taskId !== task.id) {
        publish({
          error: "Close the current task draft before editing another task.",
          errorCode: "WORKSPACE_BOARD_INVALID",
        });
        return;
      }
      taskEditDrafts.set(taskDraftKey(draft.taskId), draft);
      publish({
        taskEditor: {
          ...(taskEditDrafts.get(taskDraftKey(task.id)) ?? {
            title: task.title,
            description: task.description,
            columnId: task.columnId,
            workspaceId: task.workspaceId,
            taskId: task.id,
          }),
          open: true,
        },
      });
    },
    setTaskDraft(patch: Partial<Omit<WorkspaceTaskEditor, "taskId" | "open">>) {
      publish({ taskEditor: { ...state.taskEditor, ...patch } });
    },
    closeTaskEditor() {
      publish({ taskEditor: { ...state.taskEditor, open: false } });
    },
    clearTaskEditor() {
      const taskId = state.taskEditor.taskId;
      taskEditDrafts.delete(taskDraftKey(taskId));
      publish({
        taskEditor: taskId
          ? { ...(taskEditDrafts.get(taskDraftKey(null)) ?? emptyTaskEditor()), open: false }
          : emptyTaskEditor(),
      });
    },
    async saveLocalTask() {
      const snapshot = state.snapshot;
      const draft = state.taskEditor;
      if (!snapshot?.localTasksAvailable || !state.active || state.pending) return false;
      if (
        !draft.title.trim() ||
        draft.title.trim().length > 200 ||
        draft.description.length > 4000
      ) {
        publish({
          errorCode: "WORKSPACE_BOARD_INVALID",
          error: "Enter a title of 1–200 characters and a description of up to 4,000 characters.",
        });
        return false;
      }
      const generation = scope;
      const ok = await run("local-task", async () =>
        accept(
          await send({
            op: draft.taskId ? "updateLocalTask" : "createLocalTask",
            projectId: snapshot.projectId,
            expectedRevision: snapshot.revision,
            ...(draft.taskId ? { taskId: draft.taskId } : {}),
            title: draft.title,
            description: draft.description,
            columnId: draft.columnId,
          } as WorkspaceBoardAction),
          () => generation === scope,
        ),
      );
      if (
        ok &&
        ["taskId", "title", "description", "columnId", "workspaceId"].every(
          (key) =>
            state.taskEditor[key as keyof WorkspaceTaskEditor] ===
            draft[key as keyof WorkspaceTaskEditor],
        )
      ) {
        taskEditDrafts.delete(taskDraftKey(draft.taskId));
        publish({
          taskEditor: draft.taskId
            ? { ...(taskEditDrafts.get(taskDraftKey(null)) ?? emptyTaskEditor()), open: false }
            : emptyTaskEditor(),
        });
      }
      return ok;
    },
    async updateLocalTask(
      taskId: string,
      patch: { columnId?: string | null; rank?: number; workspaceId?: string | null },
    ) {
      const snapshot = state.snapshot;
      if (!snapshot?.localTasksAvailable || !state.active || state.pending) return false;
      const generation = scope;
      return run("local-task", async () =>
        accept(
          await send({
            op: "updateLocalTask",
            projectId: snapshot.projectId,
            expectedRevision: snapshot.revision,
            taskId,
            ...patch,
          }),
          () => generation === scope,
        ),
      );
    },
    async deleteLocalTask(taskId: string) {
      const snapshot = state.snapshot;
      if (!snapshot?.localTasksAvailable || !state.active || state.pending || !port.review)
        return false;
      const generation = scope;
      if (
        !(await port.review({
          title: "Delete task",
          message: "Delete this local task? Its workspace, if linked, stays available.",
        })) ||
        generation !== scope ||
        !state.active ||
        snapshot !== state.snapshot
      )
        return false;
      return run("local-task", async () =>
        accept(
          await send({
            op: "deleteLocalTask",
            projectId: snapshot.projectId,
            expectedRevision: snapshot.revision,
            taskId,
          }),
          () => generation === scope,
        ),
      );
    },
    setActive(active: boolean) {
      if (state.active === active) return;
      publish({ active });
    },
    hasCommentDraft(workspaceId: string): boolean {
      return comments.has(workspaceId);
    },
    hasColumnDraft(columnId: string): boolean {
      return columnDrafts.has(columnId);
    },
    setCommentDraft(workspaceId: string, value: string) {
      if (closed) return;
      comments.set(workspaceId, value.slice(0, WORKSPACE_BOARD_COMMENT_MAX));
      publish({}, true);
    },
    clearCommentDraft(workspaceId: string) {
      comments.delete(workspaceId);
      publish({}, true);
    },
    setColumnDraft(columnId: string, value: string) {
      if (closed) return;
      columnDrafts.set(columnId, value.slice(0, 32));
      publish({}, true);
    },
    clearColumnDraft(columnId: string) {
      columnDrafts.delete(columnId);
      publish({}, true);
    },
    async moveCard(workspaceId: string, columnId: string | null, rank?: number, comment?: string) {
      if (!state.snapshot || state.pending) return false;
      const seq = ++mutationSequence;
      const action: WorkspaceBoardAction = {
        op: "setCard",
        projectId: state.snapshot.projectId,
        expectedRevision: state.snapshot.revision,
        workspaceId,
        columnId,
        ...(rank === undefined ? {} : { rank }),
        ...(comment === undefined ? {} : { progressComment: comment }),
      };
      return run("card", async () => {
        const result = await send(action);
        if (seq < lastAppliedMutation) return false;
        lastAppliedMutation = seq;
        return accept(result, () => !closed);
      });
    },
    async saveComment(workspaceId: string) {
      const card = snapshotFor(workspaceId);
      const draft = comments.get(workspaceId);
      if (!card || draft === undefined) return false;
      const ok = await model.moveCard(workspaceId, card.columnId, card.rank, draft);
      // A success for an older text must not erase a newer edit typed while the
      // request was in flight.
      if (ok && comments.get(workspaceId) === draft) comments.delete(workspaceId);
      publish({}, true);
      return ok;
    },
    async addColumn(name: string) {
      if (!state.snapshot || state.pending) return false;
      const seq = ++mutationSequence;
      return run("column", async () => {
        const result = await send({
          op: "addColumn",
          projectId: state.snapshot!.projectId,
          expectedRevision: state.snapshot!.revision,
          name,
        });
        if (seq < lastAppliedMutation) return false;
        lastAppliedMutation = seq;
        return accept(result, () => !closed);
      });
    },
    async renameColumn(columnId: string, name: string) {
      if (!state.snapshot || state.pending) return false;
      const seq = ++mutationSequence;
      const ok = await run("column", async () => {
        const result = await send({
          op: "renameColumn",
          projectId: state.snapshot!.projectId,
          expectedRevision: state.snapshot!.revision,
          columnId,
          name,
        });
        if (seq < lastAppliedMutation) return false;
        lastAppliedMutation = seq;
        return accept(result, () => !closed);
      });
      if (ok) {
        const current = columnDrafts.get(columnId);
        if (current === undefined || current === name) columnDrafts.delete(columnId);
        publish({}, true);
      }
      return ok;
    },
    async moveColumn(columnId: string, toIndex: number) {
      if (!state.snapshot || state.pending) return false;
      const seq = ++mutationSequence;
      return run("column", async () => {
        const result = await send({
          op: "moveColumn",
          projectId: state.snapshot!.projectId,
          expectedRevision: state.snapshot!.revision,
          columnId,
          toIndex,
        });
        if (seq < lastAppliedMutation) return false;
        lastAppliedMutation = seq;
        return accept(result, () => !closed);
      });
    },
    async deleteColumn(columnId: string, reassignTo?: string) {
      if (!state.snapshot || state.pending) return false;
      const seq = ++mutationSequence;
      return run("column", async () => {
        const result = await send({
          op: "deleteColumn",
          projectId: state.snapshot!.projectId,
          expectedRevision: state.snapshot!.revision,
          columnId,
          ...(reassignTo ? { reassignTo } : {}),
        });
        if (seq < lastAppliedMutation) return false;
        lastAppliedMutation = seq;
        return accept(result, () => !closed);
      });
    },
  };
  return model;
}
export type WorkspaceBoardModel = ReturnType<typeof createWorkspaceBoardModel>;

export function cardForWorkspace(
  snapshot: WorkspaceBoardSnapshot | null,
  workspaceId: string,
): WorkspaceBoardCard | null {
  return snapshot?.cards.find((card) => card.workspaceId === workspaceId) ?? null;
}

export function cardsForColumn(
  snapshot: WorkspaceBoardSnapshot | null,
  columnId: string | null,
): WorkspaceBoardCard[] {
  if (!snapshot) return [];
  return snapshot.cards.filter((card) =>
    columnId === null
      ? !snapshot.columns.some((column) => column.id === card.columnId)
      : card.columnId === columnId,
  );
}

export function columnAt(
  snapshot: WorkspaceBoardSnapshot | null,
  columnId: string | null,
): WorkspaceBoardColumn | null {
  return snapshot?.columns.find((column) => column.id === columnId) ?? null;
}

export function workspaceBoardErrorMessage(error: string | null): string | null {
  if (!error) return null;
  return error.startsWith("WORKSPACE_BOARD_") ? error : `WORKSPACE_BOARD_INVALID: ${error}`;
}
