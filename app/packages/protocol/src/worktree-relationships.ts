import { z } from "zod";

/**
 * Typed relationship graph between workspaces of one project.
 *
 * User-authored kinds (directional and symmetric) can be added and removed over the
 * wire. Host-set kinds are recorded by the daemon at workspace creation and are
 * never accepted from a client. This is planning metadata; it never starts work.
 */
export const WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION = 1 as const;
/** Capability name under `server_info.features`. */
export const WORKTREE_RELATIONSHIPS_CAPABILITY = "worktreeRelationships" as const;
/** Revision of a project that has never been persisted. */
export const WORKTREE_RELATIONSHIPS_INITIAL_REVISION = "0" as const;
export const WORKTREE_RELATIONSHIPS_MAX_PER_PROJECT = 500;
export const WORKTREE_RELATIONSHIPS_MAX_PER_HOST = 4_000;
export const WORKTREE_RELATIONSHIPS_MAX_PROJECTS = 500;

export const WORKTREE_RELATIONSHIP_DIRECTIONAL_KINDS = [
  "depends_on",
  "blocks",
  "reviews",
  "validates",
  "supersedes",
  "merged_into",
  "cherry_picks_from",
] as const;
export const WORKTREE_RELATIONSHIP_SYMMETRIC_KINDS = [
  "conflicts_with",
  "shares_context_with",
] as const;
export const WORKTREE_RELATIONSHIP_HOST_KINDS = [
  "spawned_by",
  "forked_from",
  "based_on_worktree",
] as const;

export const WORKTREE_RELATIONSHIP_USER_KINDS = [
  ...WORKTREE_RELATIONSHIP_DIRECTIONAL_KINDS,
  ...WORKTREE_RELATIONSHIP_SYMMETRIC_KINDS,
] as const;
export const WORKTREE_RELATIONSHIP_KINDS = [
  ...WORKTREE_RELATIONSHIP_USER_KINDS,
  ...WORKTREE_RELATIONSHIP_HOST_KINDS,
] as const;

export type WorktreeRelationshipKind = (typeof WORKTREE_RELATIONSHIP_KINDS)[number];
export type WorktreeRelationshipUserKind = (typeof WORKTREE_RELATIONSHIP_USER_KINDS)[number];

export function isSymmetricWorktreeRelationshipKind(kind: WorktreeRelationshipKind): boolean {
  return (WORKTREE_RELATIONSHIP_SYMMETRIC_KINDS as readonly string[]).includes(kind);
}

const Id = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_:@.-]+$/, "Use letters, digits, and : _ @ . - only.");
const Revision = z.string().trim().min(1).max(128);

export const WorktreeRelationshipKindSchema = z.enum(WORKTREE_RELATIONSHIP_KINDS);
export const WorktreeRelationshipUserKindSchema = z.enum(WORKTREE_RELATIONSHIP_USER_KINDS);

export const WorktreeRelationshipSchema = z
  .object({
    kind: WorktreeRelationshipKindSchema,
    /** For symmetric kinds this is the lexically smaller id. */
    fromWorkspaceId: Id,
    toWorkspaceId: Id,
    symmetric: z.boolean(),
    origin: z.enum(["user", "host"]),
    createdAt: z.string().min(1).max(64),
  })
  .strict();
export type WorktreeRelationship = z.infer<typeof WorktreeRelationshipSchema>;

export const WorktreeRelationshipsSnapshotSchema = z
  .object({
    version: z.literal(WORKTREE_RELATIONSHIPS_PROTOCOL_VERSION),
    projectId: Id,
    revision: Revision,
    relationships: z.array(WorktreeRelationshipSchema).max(WORKTREE_RELATIONSHIPS_MAX_PER_PROJECT),
    updatedAt: z.string().max(64),
  })
  .strict();
export type WorktreeRelationshipsSnapshot = z.infer<typeof WorktreeRelationshipsSnapshotSchema>;

export const WorktreeRelationshipsErrorCodeSchema = z.enum([
  "WORKTREE_RELATIONSHIPS_DENIED",
  "WORKTREE_RELATIONSHIPS_INVALID",
  "WORKTREE_RELATIONSHIPS_SELF_EDGE",
  "WORKTREE_RELATIONSHIPS_HOST_ONLY_KIND",
  "WORKTREE_RELATIONSHIPS_NOT_FOUND",
  "WORKTREE_RELATIONSHIPS_CONFLICT",
  "WORKTREE_RELATIONSHIPS_LIMIT",
  "WORKTREE_RELATIONSHIPS_UNAVAILABLE",
]);
export type WorktreeRelationshipsErrorCode = z.infer<typeof WorktreeRelationshipsErrorCodeSchema>;

const EdgeFields = {
  projectId: Id,
  expectedRevision: Revision,
  kind: WorktreeRelationshipUserKindSchema,
  fromWorkspaceId: Id,
  toWorkspaceId: Id,
};

export const WorktreeRelationshipsActionSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("snapshot"), projectId: Id }).strict(),
  z.object({ op: z.literal("add"), ...EdgeFields }).strict(),
  z.object({ op: z.literal("remove"), ...EdgeFields }).strict(),
  z
    .object({
      op: z.literal("clear"),
      projectId: Id,
      expectedRevision: Revision,
      /** Omit to clear every user edge in the project. */
      workspaceId: Id.optional(),
    })
    .strict(),
]);
export type WorktreeRelationshipsAction = z.infer<typeof WorktreeRelationshipsActionSchema>;

export const WorktreeRelationshipsRequestSchema = z
  .object({
    type: z.literal("worktree_relationships_request"),
    requestId: z.string().trim().min(1).max(200),
    action: WorktreeRelationshipsActionSchema,
  })
  .strict();
export type WorktreeRelationshipsRequest = z.infer<typeof WorktreeRelationshipsRequestSchema>;

export const WorktreeRelationshipsResultSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("snapshot"),
      requestId: z.string().max(200),
      snapshot: WorktreeRelationshipsSnapshotSchema,
    })
    .strict(),
  z
    .object({
      kind: z.literal("updated"),
      requestId: z.string().max(200),
      snapshot: WorktreeRelationshipsSnapshotSchema,
      changed: z.boolean(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("error"),
      requestId: z.string().max(200),
      code: WorktreeRelationshipsErrorCodeSchema,
      message: z.string().max(1_024),
      /** Present on a revision conflict so the client can rebase. */
      snapshot: WorktreeRelationshipsSnapshotSchema.optional(),
    })
    .strict(),
]);
export type WorktreeRelationshipsResult = z.infer<typeof WorktreeRelationshipsResultSchema>;

export const WorktreeRelationshipsResponseSchema = z
  .object({
    type: z.literal("worktree_relationships_response"),
    payload: WorktreeRelationshipsResultSchema,
  })
  .strict();
export type WorktreeRelationshipsResponse = z.infer<typeof WorktreeRelationshipsResponseSchema>;
