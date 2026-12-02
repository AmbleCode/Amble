import { z } from "zod";

/**
 * Manual project workflow state for workspaces and standalone local tasks.
 *
 * This is deliberately not agent execution state. A card's column, rank and progress
 * comment are user-authored planning data. Nothing in this contract can complete a
 * task, an agent, a turn or a test, and nothing here is derived from Activity.
 */
export const WORKSPACE_BOARD_PROTOCOL_VERSION = 1 as const;
/** The revision of a project board that has never been persisted. */
export const WORKSPACE_BOARD_INITIAL_REVISION = "0" as const;
export const WORKSPACE_BOARD_MAX_COLUMNS = 20;
export const WORKSPACE_BOARD_MAX_CARDS = 4_000;
export const WORKSPACE_BOARD_COLUMN_NAME_MAX = 32;
export const WORKSPACE_BOARD_COMMENT_MAX = 500;
export const WORKSPACE_BOARD_TASK_TITLE_MAX = 200;
export const WORKSPACE_BOARD_TASK_DESCRIPTION_MAX = 4_000;

export const WORKSPACE_BOARD_COLUMN_COLORS = [
  "neutral",
  "blue",
  "sky",
  "violet",
  "amber",
  "emerald",
  "rose",
  "indigo",
] as const;

export type WorkspaceBoardColumnColor = (typeof WORKSPACE_BOARD_COLUMN_COLORS)[number];

const Id = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_:@.-]+$/, "Use letters, digits, and : _ @ . - only.");
const Revision = z.string().trim().min(1).max(128);
const ColumnId = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_-]*$/, "Use lowercase letters, digits, _ and - only.");
const ColumnName = z.string().trim().min(1).max(WORKSPACE_BOARD_COLUMN_NAME_MAX);
const ProgressComment = z.string().max(WORKSPACE_BOARD_COMMENT_MAX);

export const WorkspaceBoardColumnSchema = z
  .object({
    id: ColumnId,
    name: ColumnName,
    color: z.enum(WORKSPACE_BOARD_COLUMN_COLORS),
  })
  .strict();
export type WorkspaceBoardColumn = z.infer<typeof WorkspaceBoardColumnSchema>;

export const WorkspaceBoardCardSchema = z
  .object({
    workspaceId: Id,
    /** Null keeps an Unassigned card's progress note without inventing a column. */
    columnId: ColumnId.nullable(),
    rank: z.number().int().min(0).max(WORKSPACE_BOARD_MAX_CARDS),
    progressComment: ProgressComment,
    updatedAt: z.string().max(64),
  })
  .strict();
export type WorkspaceBoardCard = z.infer<typeof WorkspaceBoardCardSchema>;

const TaskTitle = z.string().trim().min(1).max(WORKSPACE_BOARD_TASK_TITLE_MAX);
const TaskDescription = z.string().max(WORKSPACE_BOARD_TASK_DESCRIPTION_MAX);

/** Local planning data. Creating or linking a task never starts work. */
export const WorkspaceBoardLocalTaskSchema = z
  .object({
    id: Id,
    title: TaskTitle,
    description: TaskDescription,
    columnId: ColumnId.nullable(),
    rank: z.number().int().min(0).max(WORKSPACE_BOARD_MAX_CARDS),
    workspaceId: Id.nullable(),
    createdAt: z.string().min(1).max(64),
    updatedAt: z.string().min(1).max(64),
  })
  .strict();
export type WorkspaceBoardLocalTask = z.infer<typeof WorkspaceBoardLocalTaskSchema>;

/**
 * COMPAT(workspaceBoardCardActivity): added in the card-activity change, remove after 2027-06-30.
 * Read-only live work state shown beside a card. It is never stored with the board,
 * never moves a card, and never completes a task. `unavailable` means "could not be
 * read", not "no activity".
 */
export const WORKSPACE_BOARD_CARD_ACTIVITY_CAPABILITY = "workspaceBoardCardActivity" as const;
export const WORKSPACE_BOARD_PULL_REQUEST_STATES = ["open", "draft", "merged", "closed"] as const;
export const WORKSPACE_BOARD_CHECK_ROLLUPS = ["passing", "failing", "pending", "none"] as const;
export type WorkspaceBoardPullRequestState = (typeof WORKSPACE_BOARD_PULL_REQUEST_STATES)[number];
export type WorkspaceBoardCheckRollup = (typeof WORKSPACE_BOARD_CHECK_ROLLUPS)[number];

export const WorkspaceBoardCardActivitySchema = z
  .object({
    workspaceId: Id,
    state: z.enum(["available", "unavailable"]),
    diff: z
      .object({
        added: z.number().int().min(0).max(100_000_000),
        removed: z.number().int().min(0).max(100_000_000),
        files: z.number().int().min(0).max(1_000_000).optional(),
        comparisonBranch: z.string().max(200).optional(),
      })
      .strict()
      .optional(),
    pullRequest: z
      .object({
        number: z.number().int().min(1).max(1_000_000_000),
        state: z.enum(WORKSPACE_BOARD_PULL_REQUEST_STATES),
        checks: z.enum(WORKSPACE_BOARD_CHECK_ROLLUPS).optional(),
      })
      .strict()
      .optional(),
    agent: z
      .object({
        present: z.boolean(),
        status: z.string().max(80).optional(),
        lastMessage: z.string().max(300).optional(),
        updatedAt: z.string().max(64).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type WorkspaceBoardCardActivity = z.infer<typeof WorkspaceBoardCardActivitySchema>;

export const WorkspaceBoardSnapshotSchema = z
  .object({
    version: z.literal(WORKSPACE_BOARD_PROTOCOL_VERSION),
    projectId: Id,
    revision: Revision,
    columns: z.array(WorkspaceBoardColumnSchema).min(1).max(WORKSPACE_BOARD_MAX_COLUMNS),
    cards: z.array(WorkspaceBoardCardSchema).max(WORKSPACE_BOARD_MAX_CARDS),
    updatedAt: z.string().max(64),
    /** Sent only for explicit includeLocalTasks requests or new local-task actions. */
    localTasksAvailable: z.boolean().optional(),
    localTasks: z.array(WorkspaceBoardLocalTaskSchema).max(WORKSPACE_BOARD_MAX_CARDS).optional(),
    // COMPAT(workspaceBoardCardActivity): sent only for includeCardActivity requests; remove after 2027-06-30.
    cardActivity: z
      .array(WorkspaceBoardCardActivitySchema)
      .max(WORKSPACE_BOARD_MAX_CARDS)
      .optional(),
  })
  .strict();
export type WorkspaceBoardSnapshot = z.infer<typeof WorkspaceBoardSnapshotSchema>;

export const WorkspaceBoardErrorCodeSchema = z.enum([
  "WORKSPACE_BOARD_DENIED",
  "WORKSPACE_BOARD_INVALID",
  "WORKSPACE_BOARD_NOT_FOUND",
  "WORKSPACE_BOARD_CONFLICT",
  "WORKSPACE_BOARD_COLUMN_IN_USE",
  "WORKSPACE_BOARD_UNAVAILABLE",
]);
export type WorkspaceBoardErrorCode = z.infer<typeof WorkspaceBoardErrorCodeSchema>;

const ExpectedRevision = { expectedRevision: Revision };
const Project = {
  projectId: Id,
  /** Capability-gated opt-in: strict older clients keep the original snapshot shape. */
  includeLocalTasks: z.literal(true).optional(),
  // COMPAT(workspaceBoardCardActivity): opt-in live activity; remove after 2027-06-30.
  includeCardActivity: z.literal(true).optional(),
};

export const WorkspaceBoardActionSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("snapshot"), ...Project }).strict(),
  z
    .object({
      op: z.literal("createLocalTask"),
      ...Project,
      ...ExpectedRevision,
      title: TaskTitle,
      description: TaskDescription.optional(),
      columnId: ColumnId.nullable(),
      rank: z.number().int().min(0).max(WORKSPACE_BOARD_MAX_CARDS).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("updateLocalTask"),
      ...Project,
      ...ExpectedRevision,
      taskId: Id,
      title: TaskTitle.optional(),
      description: TaskDescription.optional(),
      columnId: ColumnId.nullable().optional(),
      rank: z.number().int().min(0).max(WORKSPACE_BOARD_MAX_CARDS).optional(),
      /** Explicit link/unlink; the host validates current workspace authority. */
      workspaceId: Id.nullable().optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("deleteLocalTask"),
      ...Project,
      ...ExpectedRevision,
      taskId: Id,
    })
    .strict(),
  z
    .object({
      op: z.literal("setCard"),
      ...Project,
      ...ExpectedRevision,
      workspaceId: Id,
      /** `null` returns the workspace to the client's Unassigned lane. */
      columnId: ColumnId.nullable(),
      rank: z.number().int().min(0).max(WORKSPACE_BOARD_MAX_CARDS).optional(),
      /** Omitted leaves the existing comment alone. "" clears it. */
      progressComment: ProgressComment.optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("addColumn"),
      ...Project,
      ...ExpectedRevision,
      name: ColumnName,
      color: z.enum(WORKSPACE_BOARD_COLUMN_COLORS).optional(),
    })
    .strict(),
  z
    .object({
      op: z.literal("renameColumn"),
      ...Project,
      ...ExpectedRevision,
      columnId: ColumnId,
      name: ColumnName,
    })
    .strict(),
  z
    .object({
      op: z.literal("moveColumn"),
      ...Project,
      ...ExpectedRevision,
      columnId: ColumnId,
      toIndex: z
        .number()
        .int()
        .min(0)
        .max(WORKSPACE_BOARD_MAX_COLUMNS - 1),
    })
    .strict(),
  z
    .object({
      op: z.literal("deleteColumn"),
      ...Project,
      ...ExpectedRevision,
      columnId: ColumnId,
      /** Required when the column holds cards; otherwise the delete is refused. */
      reassignTo: ColumnId.optional(),
    })
    .strict(),
]);
export type WorkspaceBoardAction = z.infer<typeof WorkspaceBoardActionSchema>;

export const WorkspaceBoardRequestSchema = z
  .object({
    type: z.literal("workspace_board_request"),
    requestId: Id,
    action: WorkspaceBoardActionSchema,
  })
  .strict();
export type WorkspaceBoardRequest = z.infer<typeof WorkspaceBoardRequestSchema>;

export const WorkspaceBoardResultSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("snapshot"), snapshot: WorkspaceBoardSnapshotSchema }).strict(),
  z
    .object({
      kind: z.literal("updated"),
      snapshot: WorkspaceBoardSnapshotSchema,
      reassigned: z.number().int().min(0).max(WORKSPACE_BOARD_MAX_CARDS),
    })
    .strict(),
  z
    .object({
      kind: z.literal("error"),
      code: WorkspaceBoardErrorCodeSchema,
      message: z.string().max(1_024),
      /** Present on conflicts so the client can recover without a second round trip. */
      snapshot: WorkspaceBoardSnapshotSchema.optional(),
    })
    .strict(),
]);
export type WorkspaceBoardResult = z.infer<typeof WorkspaceBoardResultSchema>;

export const WorkspaceBoardResponseSchema = z
  .object({
    type: z.literal("workspace_board_response"),
    payload: z
      .object({
        requestId: Id,
        result: WorkspaceBoardResultSchema,
      })
      .strict(),
  })
  .strict();
export type WorkspaceBoardResponse = z.infer<typeof WorkspaceBoardResponseSchema>;

const DEFAULT_COLUMNS: readonly WorkspaceBoardColumn[] = [
  { id: "todo", name: "Todo", color: "neutral" },
  { id: "in-progress", name: "In progress", color: "blue" },
  { id: "in-review", name: "In review", color: "violet" },
  { id: "completed", name: "Done", color: "emerald" },
];

/**
 * Portions Copyright (c) 2026 Lovecast Inc. MIT License.
 * Amble keeps the labels but uses its own palette and no completion semantics.
 */
export function workspaceBoardDefaultColumns(): WorkspaceBoardColumn[] {
  return DEFAULT_COLUMNS.map((column) => ({
    id: column.id,
    name: column.name,
    color: column.color,
  }));
}

/** Portions Copyright (c) 2026 Lovecast Inc. MIT License (slug generation). */
export function workspaceBoardColumnId(name: string, existingIds: readonly string[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "status";
  const used = new Set(existingIds);
  if (!used.has(base)) return base;
  for (let index = 2; index < 100; index += 1) {
    const candidate = `${base}-${index}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export function normalizeWorkspaceBoardColumnName(name: string): string {
  return name.replace(/\s+/g, " ").trim();
}

export function workspaceBoardColumnNameKey(name: string): string {
  return normalizeWorkspaceBoardColumnName(name).toLowerCase();
}
