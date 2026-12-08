import { randomUUID } from "node:crypto";
import {
  WORKTREE_RELATIONSHIPS_INITIAL_REVISION,
  WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION,
  WORKTREE_RELATIONSHIP_HOST_KINDS,
  WorktreeRelationshipsRequestSchema,
  isSymmetricWorktreeRelationshipKind,
  type WorktreeRelationship,
  type WorktreeRelationshipKind,
  type WorktreeRelationshipsAction,
  type WorktreeRelationshipsResult,
  type WorktreeRelationshipsSnapshot,
} from "@getpaseo/protocol/worktree-relationships";
import {
  WORKTREE_RELATIONSHIPS_MESSAGE,
  WorktreeRelationshipsFailure,
  WorktreeRelationshipsStorageError,
} from "./errors.js";
import { compareWorktreeRelationships } from "./read.js";
import { WorktreeRelationshipsStore, type StoredWorktreeRelationshipsProject } from "./store.js";

/** The existing workspace-directory authority, adapted by the bootstrap owner. */
export interface WorktreeRelationshipsWorkspace {
  workspaceId: string;
  projectId: string;
  archivedAt?: string | null;
}
export interface WorktreeRelationshipsWorkspaceSource {
  listProject(projectId: string): Promise<readonly WorktreeRelationshipsWorkspace[]>;
  get(workspaceId: string): Promise<WorktreeRelationshipsWorkspace | null>;
}

/**
 * Session-scoped authority. Every assertion must read current grants, not a snapshot
 * taken when the socket connected, and must reject app-only viewers.
 */
export interface WorktreeRelationshipsAuthority {
  callerId: string;
  assertDeveloper(): void | Promise<void>;
  assertProject(projectId: string): void | Promise<void>;
  assertWorkspace(workspaceId: string, projectId: string): void | Promise<void>;
  /** Final synchronous fence before persistence or an outgoing snapshot. */
  assertCurrent?(projectId: string, workspaceId?: string): void;
  signal?: AbortSignal;
}

export interface WorktreeRelationshipsServiceOptions {
  hostHome: string;
  workspaces: WorktreeRelationshipsWorkspaceSource;
  store?: WorktreeRelationshipsStore;
  now?: () => Date;
  createRevision?: () => string;
}

export interface RecordHostRelationshipInput {
  projectId: string;
  kind: (typeof WORKTREE_RELATIONSHIP_HOST_KINDS)[number];
  fromWorkspaceId: string;
  toWorkspaceId: string;
}

export type WorktreeRelationshipsService = ReturnType<typeof createWorktreeRelationshipsService>;

/** Symmetric edges are stored once, lexically smaller id first. */
function normalizeEdge(
  kind: WorktreeRelationshipKind,
  fromWorkspaceId: string,
  toWorkspaceId: string,
): { from: string; to: string; symmetric: boolean } {
  const symmetric = isSymmetricWorktreeRelationshipKind(kind);
  if (symmetric && fromWorkspaceId > toWorkspaceId) {
    return { from: toWorkspaceId, to: fromWorkspaceId, symmetric };
  }
  return { from: fromWorkspaceId, to: toWorkspaceId, symmetric };
}

function sameEdge(
  edge: WorktreeRelationship,
  kind: WorktreeRelationshipKind,
  from: string,
  to: string,
): boolean {
  return edge.kind === kind && edge.fromWorkspaceId === from && edge.toWorkspaceId === to;
}

export function createWorktreeRelationshipsService(options: WorktreeRelationshipsServiceOptions) {
  const store = options.store ?? new WorktreeRelationshipsStore(options.hostHome);
  const now = options.now ?? (() => new Date());
  const newRevision = options.createRevision ?? randomUUID;
  let tail: Promise<unknown> = Promise.resolve();

  function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(operation, operation);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  function currentProject(projectId: string): StoredWorktreeRelationshipsProject {
    return (
      store.get(projectId) ?? {
        projectId,
        revision: WORKTREE_RELATIONSHIPS_INITIAL_REVISION,
        relationships: [],
        updatedAt: now().toISOString(),
      }
    );
  }

  /** Current authority after every await; a failure is always DENIED. */
  async function revalidate(
    authority: WorktreeRelationshipsAuthority,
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
      throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_DENIED");
    }
  }

  async function assertWorkspace(
    authority: WorktreeRelationshipsAuthority,
    workspaceId: string,
    projectId: string,
  ): Promise<void> {
    await revalidate(authority, projectId, workspaceId);
    const workspace = await options.workspaces.get(workspaceId);
    if (!workspace || workspace.projectId !== projectId || workspace.archivedAt) {
      throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_NOT_FOUND");
    }
    await revalidate(authority, projectId, workspaceId);
  }

  /** Omits edges whose end is archived, moved or no longer current for the caller. */
  async function buildSnapshot(
    project: StoredWorktreeRelationshipsProject,
    authority?: WorktreeRelationshipsAuthority,
  ): Promise<WorktreeRelationshipsSnapshot> {
    const workspaces = await options.workspaces.listProject(project.projectId);
    const active = new Set(
      workspaces
        .filter((w) => w.projectId === project.projectId && !w.archivedAt)
        .map((w) => w.workspaceId),
    );
    const visible = (workspaceId: string): boolean => {
      if (!active.has(workspaceId)) return false;
      try {
        authority?.assertCurrent?.(project.projectId, workspaceId);
        return true;
      } catch {
        return false;
      }
    };
    return {
      version: WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION,
      projectId: project.projectId,
      revision: project.revision,
      relationships: project.relationships
        .filter((edge) => visible(edge.fromWorkspaceId) && visible(edge.toWorkspaceId))
        .map((edge) => Object.assign({}, edge))
        .sort(compareWorktreeRelationships),
      updatedAt: project.updatedAt,
    };
  }

  async function conflict(
    project: StoredWorktreeRelationshipsProject,
    authority: WorktreeRelationshipsAuthority,
  ) {
    return new WorktreeRelationshipsFailure(
      "WORKTREE_RELATIONSHIPS_CONFLICT",
      WORKTREE_RELATIONSHIPS_MESSAGE.WORKTREE_RELATIONSHIPS_CONFLICT,
      await buildSnapshot(project, authority),
    );
  }

  function persist(
    project: StoredWorktreeRelationshipsProject,
    relationships: WorktreeRelationship[],
  ): StoredWorktreeRelationshipsProject {
    const next = {
      projectId: project.projectId,
      revision: newRevision(),
      relationships: relationships.sort(compareWorktreeRelationships),
      updatedAt: now().toISOString(),
    };
    store.save(next);
    return next;
  }

  async function run(
    requestId: string,
    action: WorktreeRelationshipsAction,
    authority: WorktreeRelationshipsAuthority,
  ): Promise<WorktreeRelationshipsResult> {
    await revalidate(authority, action.projectId);
    const project = currentProject(action.projectId);

    if (action.op === "snapshot") {
      const snapshot = await buildSnapshot(project, authority);
      await revalidate(authority, action.projectId);
      return { kind: "snapshot", requestId, snapshot };
    }
    if (project.revision !== action.expectedRevision) throw await conflict(project, authority);

    let relationships = project.relationships;
    let changed = false;

    if (action.op === "add" || action.op === "remove") {
      if (action.fromWorkspaceId === action.toWorkspaceId) {
        throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_SELF_EDGE");
      }
      const edge = normalizeEdge(action.kind, action.fromWorkspaceId, action.toWorkspaceId);
      if (action.op === "add") {
        await assertWorkspace(authority, action.fromWorkspaceId, action.projectId);
        await assertWorkspace(authority, action.toWorkspaceId, action.projectId);
        if (!relationships.some((e) => sameEdge(e, action.kind, edge.from, edge.to))) {
          relationships = [
            ...relationships,
            {
              kind: action.kind,
              fromWorkspaceId: edge.from,
              toWorkspaceId: edge.to,
              symmetric: edge.symmetric,
              origin: "user",
              createdAt: now().toISOString(),
            },
          ];
          changed = true;
        }
      } else {
        // Removal skips the directory lookup so edges to archived ends can be cleaned up.
        const kept = relationships.filter(
          (e) => !(e.origin === "user" && sameEdge(e, action.kind, edge.from, edge.to)),
        );
        changed = kept.length !== relationships.length;
        relationships = kept;
      }
    } else {
      const { workspaceId } = action;
      const kept = relationships.filter(
        (e) =>
          e.origin !== "user" ||
          (workspaceId !== undefined &&
            e.fromWorkspaceId !== workspaceId &&
            e.toWorkspaceId !== workspaceId),
      );
      changed = kept.length !== relationships.length;
      relationships = kept;
    }

    let next = project;
    if (changed) {
      // The directory reads above awaited; fence once more before writing.
      await revalidate(authority, action.projectId);
      next = persist(project, [...relationships]);
    }
    const snapshot = await buildSnapshot(next, authority);
    await revalidate(authority, action.projectId);
    return { kind: "updated", requestId, snapshot, changed };
  }

  function toError(requestId: string, error: unknown): WorktreeRelationshipsResult {
    if (error instanceof WorktreeRelationshipsFailure) {
      return {
        kind: "error",
        requestId,
        code: error.code,
        message: error.message,
        ...(error.snapshot ? { snapshot: error.snapshot } : {}),
      };
    }
    const code = "WORKTREE_RELATIONSHIPS_UNAVAILABLE" as const;
    return {
      kind: "error",
      requestId,
      code,
      message:
        error instanceof WorktreeRelationshipsStorageError
          ? error.message
          : WORKTREE_RELATIONSHIPS_MESSAGE[code],
    };
  }

  function rawRequestId(raw: unknown): string {
    const id = (raw as { requestId?: unknown } | null)?.requestId;
    return typeof id === "string" ? id.slice(0, 200) : "";
  }

  function isHostKindRequest(raw: unknown): boolean {
    const kind = (raw as { action?: { kind?: unknown } } | null)?.action?.kind;
    return (
      typeof kind === "string" &&
      (WORKTREE_RELATIONSHIP_HOST_KINDS as readonly string[]).includes(kind)
    );
  }

  return {
    /** Never throws: every failure becomes a typed `error` result. */
    handle(
      raw: unknown,
      authority: WorktreeRelationshipsAuthority,
    ): Promise<WorktreeRelationshipsResult> {
      return exclusive(async () => {
        // Authentication precedes parsing: a caller that lost access learns nothing
        // about the request shape, and a malformed request cannot skip the check.
        try {
          await authority.assertDeveloper();
        } catch {
          return toError(
            rawRequestId(raw),
            new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_DENIED"),
          );
        }
        const parsed = WorktreeRelationshipsRequestSchema.safeParse(raw);
        if (!parsed.success) {
          const code = isHostKindRequest(raw)
            ? "WORKTREE_RELATIONSHIPS_HOST_ONLY_KIND"
            : "WORKTREE_RELATIONSHIPS_INVALID";
          return toError(rawRequestId(raw), new WorktreeRelationshipsFailure(code));
        }
        const { requestId, action } = parsed.data;
        return run(requestId, action, authority).catch((error: unknown) =>
          toError(requestId, error),
        );
      });
    },

    /**
     * Host-only write for spawned_by, forked_from and based_on_worktree. No
     * revision guard and no session authority; callers are daemon code paths.
     * Returns whether a new edge was stored.
     */
    recordHostRelationship(input: RecordHostRelationshipInput): Promise<boolean> {
      return exclusive(async () => {
        if (!(WORKTREE_RELATIONSHIP_HOST_KINDS as readonly string[]).includes(input.kind)) {
          throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_INVALID");
        }
        if (input.fromWorkspaceId === input.toWorkspaceId) {
          throw new WorktreeRelationshipsFailure("WORKTREE_RELATIONSHIPS_SELF_EDGE");
        }
        const project = currentProject(input.projectId);
        if (
          project.relationships.some((e) =>
            sameEdge(e, input.kind, input.fromWorkspaceId, input.toWorkspaceId),
          )
        ) {
          return false;
        }
        persist(project, [
          ...project.relationships,
          {
            kind: input.kind,
            fromWorkspaceId: input.fromWorkspaceId,
            toWorkspaceId: input.toWorkspaceId,
            symmetric: false,
            origin: "host",
            createdAt: now().toISOString(),
          },
        ]);
        return true;
      });
    },
  };
}
