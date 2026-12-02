import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import {
  WORKSPACE_BOARD_MAX_CARDS,
  WORKSPACE_BOARD_PROTOCOL_VERSION,
  WorkspaceBoardCardSchema,
  WorkspaceBoardColumnSchema,
  WorkspaceBoardLocalTaskSchema,
  type WorkspaceBoardCard,
  type WorkspaceBoardColumn,
  type WorkspaceBoardLocalTask,
} from "@getpaseo/protocol/workspace-board";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";

const MAX_STATE_BYTES = 8 * 1024 * 1024;
const MAX_PROJECT_BOARDS = 500;

const StoredBoardSchema = z
  .object({
    projectId: z.string().min(1).max(200),
    revision: z.string().min(1).max(128),
    columns: z.array(WorkspaceBoardColumnSchema).min(1),
    cards: z.array(WorkspaceBoardCardSchema),
    // Version 1 boards written before local tasks omitted this field.
    localTasks: z.array(WorkspaceBoardLocalTaskSchema).max(WORKSPACE_BOARD_MAX_CARDS).default([]),
    updatedAt: z.string().min(1).max(64),
  })
  .strict();

const StoredStateSchema = z
  .object({
    version: z.literal(WORKSPACE_BOARD_PROTOCOL_VERSION),
    boards: z.array(StoredBoardSchema).max(MAX_PROJECT_BOARDS),
  })
  .strict()
  .refine(
    (state) =>
      state.boards.reduce(
        (total, board) => total + board.cards.length + board.localTasks.length,
        0,
      ) <= WORKSPACE_BOARD_MAX_CARDS,
    "Board storage exceeds the card and task limit.",
  );

export interface StoredWorkspaceBoard {
  projectId: string;
  revision: string;
  columns: WorkspaceBoardColumn[];
  cards: WorkspaceBoardCard[];
  localTasks: WorkspaceBoardLocalTask[];
  updatedAt: string;
}

export class WorkspaceBoardStorageError extends Error {
  readonly code = "WORKSPACE_BOARD_UNAVAILABLE";

  constructor(message: string) {
    super(message);
    this.name = "WorkspaceBoardStorageError";
  }
}

/**
 * One host-owned store shared by every session. No session may point this at a
 * caller-supplied path, and no agent/activity data is written here.
 */
export interface WorkspaceBoardStoreOptions {
  /** Test-only lower bound. Production always uses 8 MiB. */
  maxStateBytes?: number;
}

export class WorkspaceBoardStore {
  private readonly file: string;
  private readonly maxStateBytes: number;
  private boards: StoredWorkspaceBoard[];

  constructor(hostHome: string, options: WorkspaceBoardStoreOptions = {}) {
    this.file = path.join(hostHome, "workspace-board", "state.json");
    this.maxStateBytes = options.maxStateBytes ?? MAX_STATE_BYTES;
    this.boards = this.read();
  }

  get(projectId: string): StoredWorkspaceBoard | null {
    const found = this.boards.find((board) => board.projectId === projectId);
    return found ? cloneBoard(found) : null;
  }

  save(
    board: Omit<StoredWorkspaceBoard, "localTasks"> & { localTasks?: WorkspaceBoardLocalTask[] },
  ): void {
    const parsed = StoredBoardSchema.parse(board);
    const next = [
      ...this.boards.filter((candidate) => candidate.projectId !== parsed.projectId),
      parsed,
    ];
    if (next.length > MAX_PROJECT_BOARDS) {
      throw new WorkspaceBoardStorageError(
        "This computer has reached its manual board limit. Remove unused project boards before continuing.",
      );
    }
    if (
      next.reduce(
        (total, candidate) => total + candidate.cards.length + candidate.localTasks.length,
        0,
      ) > WORKSPACE_BOARD_MAX_CARDS
    ) {
      throw new WorkspaceBoardStorageError(
        "This computer has reached its manual board card and task limit.",
      );
    }
    const state = { version: WORKSPACE_BOARD_PROTOCOL_VERSION, boards: next } as const;
    const serialized = JSON.stringify(state);
    // Enforce the same bound on write as on read, before replacing disk or memory.
    if (Buffer.byteLength(serialized, "utf8") > this.maxStateBytes) {
      throw new WorkspaceBoardStorageError(
        "Workspace board storage is too large to save. Shorten task descriptions or progress notes, or remove unused project boards.",
      );
    }
    this.persist(serialized, next);
  }

  private read(): StoredWorkspaceBoard[] {
    try {
      if (statSync(this.file).size > this.maxStateBytes) {
        throw new WorkspaceBoardStorageError("Workspace board storage is too large to load.");
      }
      const raw = JSON.parse(readFileSync(this.file, "utf8")) as unknown;
      return StoredStateSchema.parse(raw).boards.map(cloneBoard);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      if (error instanceof WorkspaceBoardStorageError) throw error;
      throw new WorkspaceBoardStorageError(
        "Workspace board storage could not be read. Restore its backup before continuing.",
      );
    }
  }

  private persist(serialized: string, boards: readonly StoredWorkspaceBoard[]): void {
    writePrivateFileAtomicSync(this.file, serialized);
    this.boards = boards.map(cloneBoard);
  }
}

export function createWorkspaceBoardRevision(): string {
  return randomUUID();
}

function cloneBoard(board: StoredWorkspaceBoard): StoredWorkspaceBoard {
  return {
    projectId: board.projectId,
    revision: board.revision,
    columns: board.columns.map((column) => ({
      id: column.id,
      name: column.name,
      color: column.color,
    })),
    cards: board.cards.map((card) => ({
      workspaceId: card.workspaceId,
      columnId: card.columnId,
      rank: card.rank,
      progressComment: card.progressComment,
      updatedAt: card.updatedAt,
    })),
    localTasks: board.localTasks.map((task) => ({ ...task })),
    updatedAt: board.updatedAt,
  };
}
