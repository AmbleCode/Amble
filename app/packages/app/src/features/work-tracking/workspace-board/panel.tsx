import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveTextInput } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { WorkspaceBoardCard, WorkspaceBoardColumn } from "@getpaseo/protocol/workspace-board";
import { cardForWorkspace, type WorkspaceBoardModel, type WorkspaceBoardState } from "./model";
import { workspaceBoardStatusOptions } from "./options";
import { LocalTaskCard, TaskComposer } from "./task-cards";
import { projectBoardTasks, taskMatches, type TaskProjection } from "./projection";
import type { WorkspaceBoardCardActivity } from "@getpaseo/protocol/workspace-board";
import { activityByWorkspace } from "./card-activity-view";
import { CardActivity, CardRelationships } from "./card-activity";
import {
  buildCreationGraph,
  projectRelationships,
  relationshipSummaryText,
  type ProjectedRelationships,
} from "./relationship-view";
import { useWorktreeRelationships, type WorktreeRelationshipsPorts } from "./use-relationships";

export interface WorkspaceBoardWorkspace {
  id: string;
  name: string;
  title?: string | null;
  projectId: string;
  projectDisplayName?: string;
  /** Descriptor field: the workspace this one was created from, when known. */
  parentWorkspaceId?: string | null;
}

export interface WorkspaceBoardPanelProps {
  model: WorkspaceBoardModel;
  computerName: string;
  projectName: string;
  /** Already authorized by the existing workspace directory owner. */
  workspaces: readonly WorkspaceBoardWorkspace[];
  active?: boolean;
  /** Optional; omitted or unsupported hosts show no relationship badges. */
  relationshipPorts?: WorktreeRelationshipsPorts;
  addColumnIntent?: number;
  onOpenWorkspace(workspaceId: string): void;
}

interface BoardEntry {
  workspace: WorkspaceBoardWorkspace;
  card: WorkspaceBoardCard | null;
}

interface WorkspaceBoardActions {
  refresh(): void;
  openWorkspace(workspaceId: string): void;
  move(workspaceId: string, columnId: string | null, rank?: number, comment?: string): void;
  setCommentDraft(workspaceId: string, value: string): void;
  clearCommentDraft(workspaceId: string): void;
  saveComment(workspaceId: string): Promise<boolean>;
  addColumn(name: string): Promise<boolean>;
  renameColumn(columnId: string, name: string): Promise<boolean>;
  deleteColumn(columnId: string, reassignTo?: string): Promise<boolean>;
  moveColumn(columnId: string, toIndex: number): void;
  setColumnDraft(columnId: string, value: string): void;
  clearColumnDraft(columnId: string): void;
  getCommentDraft(workspaceId: string): string;
  getColumnDraft(columnId: string): string;
  hasCommentDraft(workspaceId: string): boolean;
  hasColumnDraft(columnId: string): boolean;
}

interface BoardLive {
  activity: ReadonlyMap<string, WorkspaceBoardCardActivity>;
  relationships: ProjectedRelationships;
  nameOf(id: string): string;
}
const EMPTY_LIVE: BoardLive = {
  activity: new Map(),
  relationships: {
    byWorkspace: new Map(),
    summary: { total: 0, blocked: 0, conflicts: 0, dependencies: 0 },
  },
  nameOf: (id) => id,
};
const BoardLiveContext = createContext<BoardLive>(EMPTY_LIVE);

const EMPTY_WORKSPACES: readonly WorkspaceBoardWorkspace[] = [];

/** Composes an existing authorized workspace directory; it never lists or starts agents. */
export function WorkspaceBoardPanel({
  model,
  computerName,
  projectName,
  workspaces = EMPTY_WORKSPACES,
  active = true,
  relationshipPorts,
  addColumnIntent,
  onOpenWorkspace,
}: WorkspaceBoardPanelProps) {
  const state = useSyncExternalStore(model.subscribe, model.getState, model.getState);
  const compact = useIsCompactFormFactor();
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reassignTo, setReassignTo] = useState("");
  const [newColumnReset, setNewColumnReset] = useState(0);

  useEffect(() => {
    model.setActive(active);
    return () => model.setActive(false);
  }, [active, model]);

  const actions = useMemo<WorkspaceBoardActions>(
    () => ({
      refresh: () => {
        void model.refresh();
      },
      openWorkspace: onOpenWorkspace,
      move: (workspaceId, columnId, rank, comment) => {
        void model.moveCard(workspaceId, columnId, rank, comment);
      },
      setCommentDraft: (workspaceId, value) => model.setCommentDraft(workspaceId, value),
      clearCommentDraft: (workspaceId) => model.clearCommentDraft(workspaceId),
      saveComment: (workspaceId) => model.saveComment(workspaceId),
      addColumn: (name) => model.addColumn(name),
      renameColumn: (columnId, name) => model.renameColumn(columnId, name),
      deleteColumn: (columnId, reassignToId) => model.deleteColumn(columnId, reassignToId),
      moveColumn: (columnId, toIndex) => {
        void model.moveColumn(columnId, toIndex);
      },
      setColumnDraft: (columnId, value) => model.setColumnDraft(columnId, value),
      clearColumnDraft: (columnId) => model.clearColumnDraft(columnId),
      getCommentDraft: (workspaceId) => model.getDraftState().commentDrafts[workspaceId] ?? "",
      getColumnDraft: (columnId) => model.getDraftState().columnDrafts[columnId] ?? "",
      hasCommentDraft: (workspaceId) => model.hasCommentDraft(workspaceId),
      hasColumnDraft: (columnId) => model.hasColumnDraft(columnId),
    }),
    [model, onOpenWorkspace],
  );

  const snapshot = state.snapshot;
  const columns = useMemo(() => snapshot?.columns ?? [], [snapshot?.columns]);
  const projection = useMemo(() => projectBoardTasks(snapshot, workspaces), [snapshot, workspaces]);
  const visibleTasks = projection.tasks.filter((task) => taskMatches(task, state.search));
  const entries = useMemo(
    () =>
      projection.workspaces
        .filter((workspace) =>
          `${workspace.title ?? ""} ${workspace.name}`
            .toLocaleLowerCase()
            .includes(state.search.trim().toLocaleLowerCase()),
        )
        .map((workspace) => ({
          workspace,
          card: cardForWorkspace(snapshot, workspace.id),
        })),
    [snapshot, projection.workspaces, state.search],
  );
  const unassigned = useMemo(
    () => entries.filter((entry) => !entry.card || entry.card.columnId === null),
    [entries],
  );
  const entriesByColumn = useMemo(() => {
    const byColumn = new Map<string, BoardEntry[]>();
    for (const column of columns) {
      byColumn.set(
        column.id,
        entries.filter((entry) => entry.card?.columnId === column.id),
      );
    }
    return byColumn;
  }, [columns, entries]);
  const relationshipSnapshot = useWorktreeRelationships(
    relationshipPorts,
    state.projectId,
    active,
    snapshot?.revision ?? "",
  );
  const live = useMemo<BoardLive>(() => {
    const names = new Map(
      workspaces.map((workspace) => [workspace.id, workspace.title?.trim() || workspace.name]),
    );
    return {
      activity: activityByWorkspace(snapshot),
      relationships: projectRelationships(
        relationshipSnapshot,
        new Set(workspaces.map((workspace) => workspace.id)),
      ),
      nameOf: (id) => names.get(id) ?? id,
    };
  }, [snapshot, relationshipSnapshot, workspaces]);
  const title = projectName || workspaces[0]?.projectDisplayName || "Workspace board";
  const resetNewColumn = useCallback(() => setNewColumnReset((value) => value + 1), []);

  if (!active) return null;

  return (
    <BoardLiveContext value={live}>
      <BoardSurface
        state={state}
        snapshot={snapshot}
        columns={columns}
        entries={entries}
        unassigned={unassigned}
        entriesByColumn={entriesByColumn}
        title={title}
        computerName={computerName}
        compact={compact}
        actions={actions}
        renaming={renaming}
        deleting={deleting}
        reassignTo={reassignTo}
        onReassignTo={setReassignTo}
        onRenaming={setRenaming}
        onDeleting={setDeleting}
        newColumnReset={newColumnReset}
        onResetNewColumn={resetNewColumn}
        addColumnIntent={addColumnIntent}
        model={model}
        tasks={visibleTasks}
        workspaces={workspaces}
      />
    </BoardLiveContext>
  );
}

interface BoardSurfaceProps {
  model: WorkspaceBoardModel;
  tasks: TaskProjection[];
  workspaces: readonly WorkspaceBoardWorkspace[];
  state: WorkspaceBoardState;
  snapshot: WorkspaceBoardState["snapshot"];
  columns: readonly WorkspaceBoardColumn[];
  entries: readonly BoardEntry[];
  unassigned: readonly BoardEntry[];
  entriesByColumn: ReadonlyMap<string, readonly BoardEntry[]>;
  title: string;
  computerName: string;
  compact: boolean;
  actions: WorkspaceBoardActions;
  renaming: string | null;
  deleting: string | null;
  reassignTo: string;
  onReassignTo(value: string): void;
  onRenaming(value: string | null): void;
  onDeleting(value: string | null): void;
  newColumnReset: number;
  addColumnIntent?: number;
  onResetNewColumn(): void;
}

function BoardSurface(props: BoardSurfaceProps) {
  const scroll = useRef<ScrollView>(null);
  const revealAddStatus = useCallback(() => scroll.current?.scrollToEnd({ animated: false }), []);
  const snapshot = props.snapshot;
  const pending = props.state.pending !== null;
  const newTask = useCallback(() => props.model.openNewTask(), [props.model]);
  const newTaskInLane = useCallback(
    (columnId: string | null) => props.model.openNewTask(columnId),
    [props.model],
  );
  return (
    <ScrollView ref={scroll} style={styles.root} contentContainerStyle={styles.content}>
      <BoardHeader
        title={props.title}
        computerName={props.computerName}
        pending={pending}
        onRefresh={props.actions.refresh}
        onNewTask={newTask}
        tasksAvailable={snapshot?.localTasksAvailable === true}
        tasksKnown={snapshot !== null}
      />
      <BoardFilters model={props.model} state={props.state} compact={props.compact} />

      <BoardFeedback state={props.state} />
      <RelationshipsSummaryLine />

      {snapshot && props.state.presentation === "graph" ? (
        <CreationGraph
          entries={props.entries}
          workspaces={props.workspaces}
          columns={props.columns}
          onOpen={props.actions.openWorkspace}
        />
      ) : null}
      {snapshot && props.state.presentation !== "graph" ? (
        <ScrollView
          horizontal={!props.compact && props.state.presentation === "board"}
          style={styles.laneScroller}
          contentContainerStyle={
            props.compact || props.state.presentation === "list"
              ? styles.lanesCompact
              : styles.lanes
          }
        >
          <Lane
            key="unassigned"
            column={null}
            entries={props.unassigned}
            columns={props.columns}
            actions={props.actions}
            pending={pending}
            compact={props.compact}
            canMoveLeft={false}
            canMoveRight={false}
            renaming={false}
            deleting={false}
            reassignTo=""
            onReassignTo={props.onReassignTo}
            onRenaming={props.onRenaming}
            onDeleting={props.onDeleting}
            surface={props}
            taskCount={props.tasks.filter((task) => task.columnId === null).length}
            deleteCount={0}
            list={props.state.presentation === "list"}
            onNewTask={snapshot.localTasksAvailable ? newTaskInLane : undefined}
          />
          {props.columns.map((column, index) => (
            <Lane
              key={column.id}
              column={column}
              entries={props.entriesByColumn.get(column.id) ?? []}
              columns={props.columns}
              actions={props.actions}
              pending={pending}
              compact={props.compact}
              canMoveLeft={index > 0}
              canMoveRight={index < props.columns.length - 1}
              renaming={props.renaming === column.id}
              deleting={props.deleting === column.id}
              reassignTo={props.reassignTo}
              onReassignTo={props.onReassignTo}
              onRenaming={props.onRenaming}
              onDeleting={props.onDeleting}
              surface={props}
              taskCount={props.tasks.filter((task) => task.columnId === column.id).length}
              deleteCount={
                (snapshot.localTasks?.filter((task) => task.columnId === column.id).length ?? 0) +
                snapshot.cards.filter((card) => card.columnId === column.id).length
              }
              list={props.state.presentation === "list"}
              onNewTask={snapshot.localTasksAvailable ? newTaskInLane : undefined}
            />
          ))}
        </ScrollView>
      ) : null}
      {snapshot ? (
        <BoardAddStatus
          actions={props.actions}
          draft={props.actions.getColumnDraft("__new__")}
          pending={pending}
          resetKey={props.newColumnReset}
          onReset={props.onResetNewColumn}
          focusIntent={props.addColumnIntent}
          onReveal={revealAddStatus}
        />
      ) : null}

      {props.entries.length === 0 && props.tasks.length === 0 && snapshot ? (
        <Text style={styles.muted}>
          {props.state.search
            ? "No tasks or workspaces match these filters."
            : "No tasks or workspaces yet. Add a task to plan this project."}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function BoardFeedback({ state }: { state: WorkspaceBoardState }) {
  return (
    <>
      {state.error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {state.errorCode ? `${state.errorCode}: ${state.error}` : state.error}
        </Text>
      ) : null}
      {state.notice ? (
        <Text accessibilityLiveRegion="polite" style={styles.notice}>
          {state.notice}
        </Text>
      ) : null}
      {state.pending && state.pending !== "load" ? (
        <Text accessibilityLiveRegion="polite" style={styles.muted}>
          Saving…
        </Text>
      ) : null}
      {!state.snapshot && state.status === "unavailable" ? (
        <Text style={styles.muted}>
          Workspace boards are unavailable on this computer. Update its Amble host to use manual
          project statuses.
        </Text>
      ) : null}
      {!state.snapshot && state.status === "loading" ? (
        <Text style={styles.muted}>Loading workspace board…</Text>
      ) : null}
    </>
  );
}

function LaneTasks(props: BoardSurfaceProps & { columnId: string | null; pending: boolean }) {
  const draft = props.state.taskEditor;
  const draftColumn = props.columns.some((column) => column.id === draft.columnId)
    ? draft.columnId
    : null;
  return (
    <>
      {props.tasks
        .filter((task) => task.columnId === props.columnId)
        .map((task) => (
          <View key={task.key} style={styles.taskEntry}>
            <LocalTaskCard
              task={task.local}
              model={props.model}
              columns={props.columns}
              workspaces={props.workspaces}
              pending={props.pending}
              onOpenWorkspace={props.actions.openWorkspace}
            />
            {task.workspaces.map((workspace) => (
              <Card
                key={workspace.id}
                workspace={workspace}
                card={cardForWorkspace(props.snapshot, workspace.id)}
                columns={props.columns}
                actions={props.actions}
                pending={props.pending}
              />
            ))}
          </View>
        ))}
      {draft.open && draftColumn === props.columnId ? (
        <TaskComposer
          key={draft.taskId ?? "new"}
          model={props.model}
          draft={draft}
          columns={props.columns}
          pending={props.pending}
        />
      ) : null}
    </>
  );
}

const BOARD_PRESENTATIONS = [
  { value: "board" as const, label: "Board" },
  { value: "list" as const, label: "List" },
  { value: "graph" as const, label: "Graph" },
];
function BoardFilters({
  model,
  state,
  compact,
}: {
  model: WorkspaceBoardModel;
  state: WorkspaceBoardState;
  compact: boolean;
}) {
  const actions = useMemo(
    () => ({
      search: (value: string) => model.setSearch(value),
      presentation: (value: "board" | "list" | "graph") => model.setPresentation(value),
    }),
    [model],
  );
  return (
    <View style={styles.filters}>
      <View style={styles.search}>
        <FormTextInput
          accessibilityLabel="Search tasks and workspaces"
          initialValue={state.search}
          onChangeText={actions.search}
          placeholder="Search tasks and workspaces"
          size={compact ? "md" : "sm"}
        />
      </View>
      <SegmentedControl
        value={state.presentation}
        onValueChange={actions.presentation}
        options={BOARD_PRESENTATIONS}
        size="sm"
      />
    </View>
  );
}

function BoardHeader({
  title,
  computerName,
  pending,
  onRefresh,
  onNewTask,
  tasksAvailable,
  tasksKnown,
}: {
  title: string;
  computerName: string;
  pending: boolean;
  onRefresh(): void;
  onNewTask(): void;
  tasksAvailable: boolean;
  tasksKnown: boolean;
}) {
  return (
    <View style={styles.header}>
      <View style={styles.headerText}>
        <Text style={styles.heading}>Workspaces</Text>
        <Text style={styles.text}>{title}</Text>
        <Text style={styles.muted}>
          {computerName} · Manual workspace status, separate from agent activity and test
          results.
        </Text>
      </View>
      <View style={styles.actions}>
        <Button size="sm" variant="ghost" disabled={pending} onPress={onRefresh}>
          Refresh
        </Button>
        {tasksAvailable ? (
          <Button size="sm" variant="default" disabled={pending} onPress={onNewTask}>
            New task
          </Button>
        ) : null}
        {!tasksAvailable && tasksKnown ? (
          <Text style={styles.muted}>Local tasks require an updated host.</Text>
        ) : null}
      </View>
    </View>
  );
}

interface LaneProps {
  surface?: BoardSurfaceProps;
  taskCount?: number;
  deleteCount?: number;
  list?: boolean;
  onNewTask?(columnId: string | null): void;
  column: WorkspaceBoardColumn | null;
  entries: readonly BoardEntry[];
  columns: readonly WorkspaceBoardColumn[];
  actions: WorkspaceBoardActions;
  pending: boolean;
  compact: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  renaming: boolean;
  deleting: boolean;
  reassignTo: string;
  onReassignTo(value: string): void;
  onRenaming(value: string | null): void;
  onDeleting(value: string | null): void;
}

function Lane(props: LaneProps) {
  const column = props.column;
  const { actions, onRenaming, onDeleting, onReassignTo, reassignTo } = props;
  const title = column?.name ?? "Unassigned";
  const index = column ? props.columns.findIndex((candidate) => candidate.id === column.id) : -1;

  const moveLeft = useCallback(() => {
    if (!column) return;
    props.actions.moveColumn(column.id, Math.max(0, index - 1));
  }, [column, index, props.actions]);
  const moveRight = useCallback(() => {
    if (!column) return;
    props.actions.moveColumn(column.id, Math.min(props.columns.length - 1, index + 1));
  }, [column, index, props.actions, props.columns.length]);
  const startRename = useCallback(() => {
    if (!column) return;
    if (!actions.hasColumnDraft(column.id)) {
      actions.setColumnDraft(column.id, column.name);
    }
    onRenaming(column.id);
  }, [column, actions, onRenaming]);
  const cancelRename = useCallback(() => onRenaming(null), [onRenaming]);
  const saveRename = useCallback(() => {
    if (!column) return;
    const submitted = actions.hasColumnDraft(column.id)
      ? actions.getColumnDraft(column.id)
      : column.name;
    void actions.renameColumn(column.id, submitted).then((ok) => {
      if (!ok) return true;
      const latest = actions.getColumnDraft(column.id);
      if (!latest || latest === submitted) onRenaming(null);
      return true;
    });
  }, [column, actions, onRenaming]);
  const startDelete = useCallback(() => {
    if (!column) return;
    onDeleting(column.id);
    onReassignTo("");
  }, [column, onDeleting, onReassignTo]);
  const cancelDelete = useCallback(() => onDeleting(null), [onDeleting]);
  const saveDelete = useCallback(() => {
    if (!column) return;
    void actions.deleteColumn(column.id, reassignTo || undefined).then((ok) => {
      if (ok) onDeleting(null);
      return true;
    });
  }, [column, actions, reassignTo, onDeleting]);
  const draftColumn = column ? props.actions.getColumnDraft(column.id) : "";

  return (
    <View
      testID={`workspace-board-lane-${column?.id ?? "unassigned"}`}
      style={[styles.lane, props.compact || props.list ? styles.laneCompact : styles.laneWide]}
    >
      <LaneHeader
        column={column}
        title={title}
        count={props.entries.length + (props.taskCount ?? 0)}
        pending={props.pending}
        canMoveLeft={props.canMoveLeft}
        canMoveRight={props.canMoveRight}
        onMoveLeft={moveLeft}
        onMoveRight={moveRight}
        onRename={startRename}
        onDelete={startDelete}
      />

      {props.renaming && column ? (
        <LaneRenameEditor
          column={column}
          title={title}
          value={draftColumn}
          pending={props.pending}
          onChange={props.actions.setColumnDraft}
          onSave={saveRename}
          onCancel={cancelRename}
        />
      ) : null}

      {props.deleting && column ? (
        <LaneDeleteEditor
          column={column}
          columns={props.columns}
          count={props.deleteCount ?? props.entries.length}
          reassignTo={props.reassignTo}
          pending={props.pending}
          onReassignTo={props.onReassignTo}
          onSave={saveDelete}
          onCancel={cancelDelete}
        />
      ) : null}

      <LaneTaskSection lane={props} />

      {props.entries.map((entry) => (
        <Card
          key={entry.workspace.id}
          workspace={entry.workspace}
          card={entry.card}
          columns={props.columns}
          actions={props.actions}
          pending={props.pending}
        />
      ))}
    </View>
  );
}

function LaneTaskSection({ lane }: { lane: LaneProps }) {
  const { column, onNewTask } = lane;
  const newTask = useCallback(() => onNewTask?.(column?.id ?? null), [onNewTask, column?.id]);
  return (
    <>
      {lane.entries.length === 0 && !lane.taskCount ? (
        <Text style={styles.empty}>
          {column ? "No tasks or workspaces in this status." : "No unassigned tasks or workspaces."}
        </Text>
      ) : null}
      {lane.surface ? (
        <LaneTasks {...lane.surface} columnId={column?.id ?? null} pending={lane.pending} />
      ) : null}
      {onNewTask ? (
        <Button
          size="sm"
          variant="ghost"
          accessibilityLabel={`New task in ${column?.name ?? "Unassigned"}`}
          disabled={lane.pending}
          onPress={newTask}
        >
          Add task
        </Button>
      ) : null}
    </>
  );
}

function LaneHeader({
  column,
  title,
  count,
  pending,
  canMoveLeft,
  canMoveRight,
  onMoveLeft,
  onMoveRight,
  onRename,
  onDelete,
}: {
  column: WorkspaceBoardColumn | null;
  title: string;
  count: number;
  pending: boolean;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onMoveLeft(): void;
  onMoveRight(): void;
  onRename(): void;
  onDelete(): void;
}) {
  return (
    <View style={styles.laneHeader}>
      <View style={styles.laneTitle}>
        {column ? (
          <View
            style={[styles.colorDot, { backgroundColor: colorForColumn(column.color) }]}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        ) : null}
        <Text style={styles.laneName}>{title}</Text>
        <View
          testID={`workspace-board-count-${column?.id ?? "unassigned"}`}
          accessibilityLabel={`${title}: ${count} tasks and workspaces`}
        >
          <StatusBadge label={String(count)} size="sm" />
        </View>
      </View>
      {column ? (
        <View style={styles.laneActions}>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={`Move ${title} left`}
            disabled={!canMoveLeft || pending}
            onPress={onMoveLeft}
          >
            {"<"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={`Move ${title} right`}
            disabled={!canMoveRight || pending}
            onPress={onMoveRight}
          >
            {">"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={`Rename ${title}`}
            disabled={pending}
            onPress={onRename}
          >
            Rename
          </Button>
          <Button
            size="sm"
            variant="ghost"
            accessibilityLabel={`Delete ${title}`}
            disabled={pending}
            onPress={onDelete}
          >
            Delete
          </Button>
        </View>
      ) : null}
    </View>
  );
}

function LaneRenameEditor({
  column,
  title,
  value,
  pending,
  onChange,
  onSave,
  onCancel,
}: {
  column: WorkspaceBoardColumn;
  title: string;
  value: string;
  pending: boolean;
  onChange(columnId: string, value: string): void;
  onSave(): void;
  onCancel(): void;
}) {
  const handleChange = useCallback(
    (next: string) => onChange(column.id, next),
    [column.id, onChange],
  );
  return (
    <View style={styles.inlineEditor}>
      <AdaptiveTextInput
        accessibilityLabel={`${title} name`}
        initialValue={value}
        resetKey={`${column.id}:rename`}
        onChangeText={handleChange}
        autoCapitalize="sentences"
      />
      <View style={styles.actions}>
        <Button size="sm" disabled={pending} onPress={onSave}>
          Save status
        </Button>
        <Button size="sm" variant="ghost" onPress={onCancel}>
          Cancel
        </Button>
      </View>
    </View>
  );
}

function LaneDeleteEditor({
  column,
  columns,
  count,
  reassignTo,
  pending,
  onReassignTo,
  onSave,
  onCancel,
}: {
  column: WorkspaceBoardColumn;
  columns: readonly WorkspaceBoardColumn[];
  count: number;
  reassignTo: string;
  pending: boolean;
  onReassignTo(value: string): void;
  onSave(): void;
  onCancel(): void;
}) {
  const options = useMemo(
    () =>
      columns
        .filter((candidate) => candidate.id !== column.id)
        .map((candidate) => ({ id: candidate.id, value: candidate.id, label: candidate.name })),
    [columns, column.id],
  );
  const selectedDisplay = useMemo(
    () =>
      reassignTo
        ? { label: columns.find((candidate) => candidate.id === reassignTo)?.name ?? "" }
        : null,
    [columns, reassignTo],
  );
  return (
    <View style={styles.inlineEditor}>
      <Text style={styles.muted}>
        {count > 0
          ? `Move ${count} item${count === 1 ? "" : "s"} to another status before deleting this one.`
          : "This status is empty."}
      </Text>
      {count > 0 ? (
        <SelectField
          label="Move tasks and workspaces to"
          value={reassignTo || null}
          selectedDisplay={selectedDisplay}
          options={options}
          onChange={onReassignTo}
          placeholder="Select another status"
          emptyText="No other status"
          size="sm"
        />
      ) : null}
      <View style={styles.actions}>
        <Button
          size="sm"
          variant="outline"
          disabled={pending || (count > 0 && !reassignTo)}
          onPress={onSave}
        >
          Delete status
        </Button>
        <Button size="sm" variant="ghost" onPress={onCancel}>
          Cancel
        </Button>
      </View>
    </View>
  );
}

function BoardAddStatus({
  actions,
  draft,
  pending,
  resetKey,
  onReset,
  focusIntent,
  onReveal,
}: {
  actions: WorkspaceBoardActions;
  draft: string;
  pending: boolean;
  resetKey: number;
  onReset(): void;
  focusIntent?: number;
  onReveal(): void;
}) {
  const input = useRef<EditingTextInputHandle>(null);
  const consumedIntent = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (focusIntent === undefined || focusIntent === consumedIntent.current || pending) return;
    const frame = requestAnimationFrame(() => {
      if (!input.current) return;
      consumedIntent.current = focusIntent;
      onReveal();
      input.current.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusIntent, pending, onReveal]);
  const onChange = useCallback(
    (value: string) => actions.setColumnDraft("__new__", value),
    [actions],
  );
  const add = useCallback(() => {
    const submitted = actions.getColumnDraft("__new__");
    void actions.addColumn(submitted).then((ok) => {
      if (!ok) return true;
      const latest = actions.getColumnDraft("__new__");
      if (latest && latest !== submitted) return true;
      actions.clearColumnDraft("__new__");
      onReset();
      return true;
    });
  }, [actions, onReset]);
  return (
    <View style={styles.addColumn}>
      <Text style={styles.heading}>Add status</Text>
      <AdaptiveTextInput
        ref={input}
        accessibilityLabel="New status name"
        initialValue={draft}
        resetKey={resetKey}
        onChangeText={onChange}
        placeholder="Status name"
        autoCapitalize="sentences"
        testID="workspace-board-new-status"
      />
      <Button size="sm" disabled={pending || !draft.trim()} onPress={add}>
        Add status
      </Button>
    </View>
  );
}

interface CardProps {
  workspace: WorkspaceBoardWorkspace;
  card: WorkspaceBoardCard | null;
  columns: readonly WorkspaceBoardColumn[];
  actions: WorkspaceBoardActions;
  pending: boolean;
}

function Card({ workspace, card, columns, actions, pending }: CardProps) {
  const label = workspace.title?.trim() || workspace.name;
  const live = useContext(BoardLiveContext);
  return (
    <View style={styles.card}>
      <CardHeader label={label} workspaceId={workspace.id} onOpen={actions.openWorkspace} />
      {workspace.title && workspace.title !== workspace.name ? (
        <Text style={styles.muted}>{workspace.name}</Text>
      ) : null}
      <CardActivity activity={live.activity.get(workspace.id)} />
      <CardRelationships
        badges={live.relationships.byWorkspace.get(workspace.id)}
        nameOf={live.nameOf}
      />
      <CardStatus
        workspaceId={workspace.id}
        card={card}
        columns={columns}
        pending={pending}
        onMove={actions.move}
      />
      {card ? (
        <CardMoveControls
          label={label}
          workspaceId={workspace.id}
          card={card}
          pending={pending}
          onMove={actions.move}
        />
      ) : null}
      <CardNote
        workspaceId={workspace.id}
        label={label}
        card={card}
        draft={actions.getCommentDraft(workspace.id)}
        hasDraft={actions.hasCommentDraft(workspace.id)}
        pending={pending}
        actions={actions}
      />
    </View>
  );
}

function RelationshipsSummaryLine() {
  const live = useContext(BoardLiveContext);
  const text = relationshipSummaryText(live.relationships.summary);
  if (!text) return null;
  return (
    <Text style={styles.muted} testID="workspace-board-relationships-summary">
      {text}
    </Text>
  );
}

function CreationGraph({
  entries,
  workspaces,
  columns,
  onOpen,
}: {
  entries: readonly BoardEntry[];
  workspaces: readonly WorkspaceBoardWorkspace[];
  columns: readonly WorkspaceBoardColumn[];
  onOpen(workspaceId: string): void;
}) {
  const live = useContext(BoardLiveContext);
  const nodes = useMemo(() => {
    const shown = new Set(entries.map((entry) => entry.workspace.id));
    return buildCreationGraph(
      workspaces.filter((workspace) => shown.has(workspace.id)),
      live.nameOf,
    );
  }, [entries, workspaces, live]);
  const byId = useMemo(
    () => new Map(entries.map((entry) => [entry.workspace.id, entry])),
    [entries],
  );
  if (nodes.length === 0) return null;
  const hasAncestry = nodes.some((node) => node.parentId !== null);
  return (
    <View style={styles.graph} testID="workspace-board-graph">
      {hasAncestry ? null : (
        <Text style={styles.muted}>No workspace here was created from another one yet.</Text>
      )}
      {nodes.map((node) => {
        const entry = byId.get(node.id);
        if (!entry) return null;
        const status = columns.find((column) => column.id === entry.card?.columnId)?.name;
        return (
          <GraphRow
            key={node.id}
            entry={entry}
            depth={node.depth}
            parentName={node.parentId ? live.nameOf(node.parentId) : null}
            status={status ?? "Unassigned"}
            onOpen={onOpen}
          />
        );
      })}
    </View>
  );
}

function GraphRow({
  entry,
  depth,
  parentName,
  status,
  onOpen,
}: {
  entry: BoardEntry;
  depth: number;
  parentName: string | null;
  status: string;
  onOpen(workspaceId: string): void;
}) {
  const live = useContext(BoardLiveContext);
  const label = entry.workspace.title?.trim() || entry.workspace.name;
  const open = useCallback(() => onOpen(entry.workspace.id), [onOpen, entry.workspace.id]);
  const indent = useMemo(() => ({ marginLeft: Math.min(depth, 8) * 16 }), [depth]);
  return (
    <View
      style={[styles.card, indent]}
      accessibilityLabel={
        parentName ? `${label}, created from ${parentName}, ${status}` : `${label}, ${status}`
      }
    >
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>{label}</Text>
        <Button size="sm" variant="ghost" accessibilityLabel={`Open ${label}`} onPress={open}>
          Open
        </Button>
      </View>
      <Text style={styles.muted}>
        {status}
        {parentName ? ` · from ${parentName}` : ""}
      </Text>
      <CardActivity activity={live.activity.get(entry.workspace.id)} />
      <CardRelationships
        badges={live.relationships.byWorkspace.get(entry.workspace.id)}
        nameOf={live.nameOf}
      />
    </View>
  );
}

function CardHeader({
  label,
  workspaceId,
  onOpen,
}: {
  label: string;
  workspaceId: string;
  onOpen(workspaceId: string): void;
}) {
  const open = useCallback(() => onOpen(workspaceId), [onOpen, workspaceId]);
  return (
    <View style={styles.cardHeader}>
      <Text style={styles.cardTitle}>{label}</Text>
      <Button size="sm" variant="ghost" accessibilityLabel={`Open ${label}`} onPress={open}>
        Open
      </Button>
    </View>
  );
}

function CardStatus({
  workspaceId,
  card,
  columns,
  pending,
  onMove,
}: {
  workspaceId: string;
  card: WorkspaceBoardCard | null;
  columns: readonly WorkspaceBoardColumn[];
  pending: boolean;
  onMove: WorkspaceBoardActions["move"];
}) {
  const options = useMemo(() => workspaceBoardStatusOptions(columns), [columns]);
  const selectedDisplay = useMemo(
    () =>
      card && card.columnId !== null
        ? { label: columns.find((column) => column.id === card.columnId)?.name ?? "Status" }
        : { label: "Unassigned" },
    [card, columns],
  );
  const change = useCallback(
    (columnId: string) => onMove(workspaceId, columnId || null, card?.rank),
    [card?.rank, onMove, workspaceId],
  );
  return (
    <SelectField
      label="Status"
      value={card?.columnId ?? ""}
      selectedDisplay={selectedDisplay}
      options={options}
      onChange={change}
      placeholder="Choose a status"
      emptyText="No statuses"
      size="sm"
      disabled={pending}
    />
  );
}

function CardMoveControls({
  label,
  workspaceId,
  card,
  pending,
  onMove,
}: {
  label: string;
  workspaceId: string;
  card: WorkspaceBoardCard;
  pending: boolean;
  onMove: WorkspaceBoardActions["move"];
}) {
  const moveUp = useCallback(
    () => onMove(workspaceId, card.columnId, card.rank - 1),
    [card.columnId, card.rank, onMove, workspaceId],
  );
  const moveDown = useCallback(
    () => onMove(workspaceId, card.columnId, card.rank + 1),
    [card.columnId, card.rank, onMove, workspaceId],
  );
  return (
    <View style={styles.actions}>
      <Button
        size="sm"
        variant="ghost"
        accessibilityLabel={`Move ${label} up`}
        disabled={pending || card.rank <= 0}
        onPress={moveUp}
      >
        Move up
      </Button>
      <Button
        size="sm"
        variant="ghost"
        accessibilityLabel={`Move ${label} down`}
        disabled={pending}
        onPress={moveDown}
      >
        Move down
      </Button>
    </View>
  );
}

function CardNote({
  workspaceId,
  label,
  card,
  draft,
  hasDraft,
  pending,
  actions,
}: {
  workspaceId: string;
  label: string;
  card: WorkspaceBoardCard | null;
  draft: string;
  hasDraft: boolean;
  pending: boolean;
  actions: WorkspaceBoardActions;
}) {
  const [editing, setEditing] = useState(false);
  const start = useCallback(() => {
    if (!card) return;
    if (!hasDraft) actions.setCommentDraft(workspaceId, card.progressComment);
    setEditing(true);
  }, [actions, card, hasDraft, workspaceId]);
  const cancel = useCallback(() => {
    actions.clearCommentDraft(workspaceId);
    setEditing(false);
  }, [actions, workspaceId]);
  const save = useCallback(() => {
    void actions.saveComment(workspaceId).then((ok) => {
      if (ok) setEditing(false);
      return true;
    });
  }, [actions, workspaceId]);
  const change = useCallback(
    (value: string) => actions.setCommentDraft(workspaceId, value),
    [actions, workspaceId],
  );

  if (!card) {
    return <Text style={styles.muted}>Choose a status to add a progress note.</Text>;
  }
  if (!editing) {
    return (
      <View style={styles.noteRow}>
        <Text style={styles.note}>{card.progressComment || "No progress note."}</Text>
        <Button
          size="sm"
          variant="ghost"
          accessibilityLabel={`Edit progress note for ${label}`}
          onPress={start}
        >
          Edit note
        </Button>
      </View>
    );
  }
  return (
    <View style={styles.inlineEditor}>
      <AdaptiveTextInput
        accessibilityLabel={`Progress note for ${label}`}
        initialValue={draft}
        resetKey={workspaceId}
        onChangeText={change}
        placeholder="Short progress note"
        multiline
      />
      <View style={styles.actions}>
        <Button size="sm" disabled={pending} onPress={save}>
          Save note
        </Button>
        <Button size="sm" variant="ghost" onPress={cancel}>
          Cancel
        </Button>
      </View>
    </View>
  );
}

function colorForColumn(color: string): string {
  const palette: Record<string, string> = {
    neutral: "#8b8b8b",
    blue: "#4f8cff",
    sky: "#38bdf8",
    violet: "#a78bfa",
    amber: "#f59e0b",
    emerald: "#34d399",
    rose: "#fb7185",
    indigo: "#818cf8",
  };
  return palette[color] ?? palette.neutral!;
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface0 },
  content: { padding: theme.spacing[4], gap: theme.spacing[4] },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[3],
    flexWrap: "wrap",
  },
  headerText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
  notice: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
    gap: theme.spacing[3],
  },
  search: { flex: 1, minWidth: 200 },
  laneScroller: { flexGrow: 0 },
  taskEntry: { gap: theme.spacing[1] },
  lanes: { flexDirection: "row", alignItems: "flex-start", gap: theme.spacing[3] },
  lanesCompact: { gap: theme.spacing[3] },
  lane: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    gap: theme.spacing[3],
  },
  laneWide: { width: 300, minWidth: 300 },
  laneCompact: { width: "100%" },
  laneHeader: {
    alignItems: "stretch",
    gap: theme.spacing[2],
  },
  laneTitle: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
  },
  laneName: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    flexShrink: 1,
  },
  laneActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[1],
    justifyContent: "flex-start",
  },
  colorDot: { width: 8, height: 8, borderRadius: 4 },
  empty: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    paddingVertical: theme.spacing[2],
  },
  card: {
    backgroundColor: theme.colors.surface0,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  cardTitle: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  inlineEditor: { gap: theme.spacing[2], paddingVertical: theme.spacing[1] },
  noteRow: { gap: theme.spacing[1] },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  addColumn: { gap: theme.spacing[2], maxWidth: 360 },
  graph: { gap: theme.spacing[2] },
}));
