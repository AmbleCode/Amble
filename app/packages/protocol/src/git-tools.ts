import { z } from "zod";
import { ParsedDiffFileSchema } from "./diff-contract.js";
import {
  GitReplayStepSchema,
  GitReplayStateSchema,
  GitReplayPreviewSchema,
  GitConflictVersionsSchema,
  GitReplayGuard,
  GitReplayOperationGuard,
  GitReplayMessage,
} from "./git-replay.js";
export type {
  GitReplayStep,
  GitReplayState,
  GitReplayPreview,
  GitConflictVersions,
} from "./git-replay.js";
export {
  GitReplayStateSchema,
  GitReplayPreviewSchema,
  GitConflictVersionsSchema,
} from "./git-replay.js";

const Id = z.string().min(1).max(160);
const hasControlCharacters = (value: string) =>
  Array.from(value).some((character) => character.charCodeAt(0) < 32);
export const GitToolsPathSchema = z
  .string()
  .min(1)
  .max(4096)
  .refine(
    (p) =>
      !p.startsWith("/") &&
      !p.startsWith("\\") &&
      !/^[A-Za-z]:/.test(p) &&
      !hasControlCharacters(p) &&
      !p.includes("\\") &&
      !p.split("/").some((s) => s === ".." || s === "." || s.toLowerCase() === ".git" || s === ""),
    "Invalid repository path",
  );
export const GitToolsRefSchema = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/)
  .refine(
    (s) =>
      !s.includes("..") &&
      !s.includes("//") &&
      !s.endsWith("/") &&
      !s.endsWith(".") &&
      !s.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock")),
    "Invalid Git reference",
  );
const Oid = z.string().regex(/^[a-f0-9]{40,64}$/);
const StashOid = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const StashOpaqueToken = z.string().min(1).max(2048);
const forbiddenFullRefCharacters = new Set(["~", "^", ":", "?", "*", "[", "\\"]);
export const GitToolsFullRefSchema = z
  .string()
  .min(1)
  .max(256)
  .refine(
    (ref) =>
      /^(?:refs\/heads\/|refs\/remotes\/|refs\/tags\/)/.test(ref) &&
      !Array.from(ref).some(
        (character) =>
          character.charCodeAt(0) <= 32 ||
          character.charCodeAt(0) === 127 ||
          forbiddenFullRefCharacters.has(character),
      ) &&
      !ref.includes("..") &&
      !ref.includes("@{") &&
      !ref.includes("//") &&
      !ref.endsWith("/") &&
      !ref.endsWith(".") &&
      !ref.split("/").some((part) => part.startsWith(".") || part.endsWith(".lock")),
    "Invalid full Git reference",
  );
const LocalBranchRef = GitToolsFullRefSchema.refine((ref) => ref.startsWith("refs/heads/"));
const TagRef = GitToolsFullRefSchema.refine((ref) => ref.startsWith("refs/tags/"));
const TrackingRef = GitToolsFullRefSchema.refine((ref) => !ref.startsWith("refs/tags/"));
const RefDetailsBase = z.union([GitToolsRefSchema, GitToolsFullRefSchema]);
const ReplayToken = z.string().regex(/^[a-f0-9]{64}$/);
const Paths = z.array(GitToolsPathSchema).min(1).max(200);
const Name = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/);
const Url = z
  .string()
  .max(2048)
  .refine((s) => {
    try {
      const u = new URL(s);
      return (
        ["https:", "ssh:"].includes(u.protocol) &&
        !u.password &&
        (u.protocol !== "https:" || !u.username) &&
        !u.search &&
        !u.hash
      );
    } catch {
      return /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[A-Za-z0-9._/-]+$/.test(s) && !s.includes("..");
    }
  }, "Use a credential-free HTTPS or SSH remote");
const op = <T extends string, S extends z.ZodRawShape>(kind: T, shape: S) =>
  z.object({ kind: z.literal(kind), ...shape }).strict();
const BranchProtectionStatus = z.enum(["unknown", "protected", "unprotected"]);
export const GitToolsProjectGitPolicyEntrySchema = z
  .object({
    ref: LocalBranchRef,
    status: BranchProtectionStatus.exclude(["unknown"]),
  })
  .strict();
const ProjectGitPolicyEntries = z
  .array(GitToolsProjectGitPolicyEntrySchema)
  .max(1000)
  .refine((entries) => new Set(entries.map((entry) => entry.ref)).size === entries.length);
export const GitToolsProjectGitPolicySchema = z
  .object({
    workspaceId: Id,
    projectId: Id,
    revision: Id.nullable(),
    entries: ProjectGitPolicyEntries,
    source: z.literal("host-owner"),
  })
  .strict()
  .refine(
    (page) => page.revision !== null || page.entries.length === 0,
    "An absent project policy cannot contain decisions",
  );
export type GitToolsProjectGitPolicy = z.infer<typeof GitToolsProjectGitPolicySchema>;
// Independent remote scope: local project decisions never authorize a remote effect.
export const GitToolsRemoteProtectionKeySchema = z
  .object({
    remote: Name,
    destinationIdentity: z
      .string()
      .max(64)
      .regex(/^[0-9a-f]{64}$/),
    ref: LocalBranchRef,
  })
  .strict();
export const GitToolsRemoteProtectionDecisionSchema = z
  .object({
    ...GitToolsRemoteProtectionKeySchema.shape,
    status: BranchProtectionStatus.exclude(["unknown"]),
    revision: Id,
  })
  .strict();
const RemoteProtectionFields = {
  ...GitToolsRemoteProtectionKeySchema.shape,
  workspaceId: Id,
  projectId: Id,
  remoteOid: StashOid,
  source: z.literal("host-owner-remote"),
};
export const GitToolsRemoteProtectionSchema = z
  .object({
    ...RemoteProtectionFields,
    status: BranchProtectionStatus,
    revision: Id.nullable(),
    reviewToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
  })
  .strict()
  .refine((page) => (page.status === "unknown") === (page.revision === null));
export const GitToolsRemoteProtectionResultSchema = z
  .object({
    ...RemoteProtectionFields,
    status: BranchProtectionStatus.exclude(["unknown"]),
    revision: Id,
  })
  .strict();
export type GitToolsRemoteProtectionKey = z.infer<typeof GitToolsRemoteProtectionKeySchema>;
export type GitToolsRemoteProtectionDecision = z.infer<
  typeof GitToolsRemoteProtectionDecisionSchema
>;
export type GitToolsRemoteProtection = z.infer<typeof GitToolsRemoteProtectionSchema>;
export type GitToolsRemoteProtectionResult = z.infer<typeof GitToolsRemoteProtectionResultSchema>;
// Tag decisions have a separate persisted/negotiated namespace; branch grants cannot authorize tags.
export const GitToolsRemoteTagProtectionKeySchema = GitToolsRemoteProtectionKeySchema.extend({
  ref: TagRef,
});
export const GitToolsRemoteTagProtectionDecisionSchema =
  GitToolsRemoteProtectionDecisionSchema.extend({ ref: TagRef });
const RemoteTagProtectionFields = {
  ...RemoteProtectionFields,
  ref: TagRef,
};
export const GitToolsRemoteTagProtectionSchema = z
  .object({
    ...RemoteTagProtectionFields,
    purpose: z.literal("remote-tag-protection"),
    status: BranchProtectionStatus,
    revision: Id.nullable(),
    reviewToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
  })
  .strict()
  .refine((page) => (page.status === "unknown") === (page.revision === null));
export const GitToolsRemoteTagProtectionResultSchema = z
  .object({
    ...RemoteTagProtectionFields,
    purpose: z.literal("remote-tag-protection"),
    status: BranchProtectionStatus.exclude(["unknown"]),
    revision: Id,
  })
  .strict();
export type GitToolsRemoteTagProtectionKey = z.infer<typeof GitToolsRemoteTagProtectionKeySchema>;
export type GitToolsRemoteTagProtectionDecision = z.infer<
  typeof GitToolsRemoteTagProtectionDecisionSchema
>;
export type GitToolsRemoteTagProtection = z.infer<typeof GitToolsRemoteTagProtectionSchema>;
export type GitToolsRemoteTagProtectionResult = z.infer<
  typeof GitToolsRemoteTagProtectionResultSchema
>;
// Reviewed deletion has its own purpose/negotiation; policy-edit tokens grant no effect.
export const GitToolsRemoteBranchDeletionSchema = z
  .object({
    ...RemoteProtectionFields,
    remoteOid: StashOid.nullable(),
    purpose: z.literal("remote-branch-deletion"),
    status: BranchProtectionStatus,
    revision: Id.nullable(),
    reviewToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
  })
  .strict()
  .refine((page) => (page.status === "unknown") === (page.revision === null));
export const GitToolsRemoteBranchDeletionResultSchema = z
  .object({
    ...RemoteProtectionFields,
    remoteOid: z.null(),
    purpose: z.literal("remote-branch-deletion"),
    selectedRemoteOid: StashOid,
    status: z.literal("unprotected"),
    revision: Id,
    effect: z.literal("deleted"),
  })
  .strict();
export type GitToolsRemoteBranchDeletion = z.infer<typeof GitToolsRemoteBranchDeletionSchema>;
export type GitToolsRemoteBranchDeletionResult = z.infer<
  typeof GitToolsRemoteBranchDeletionResultSchema
>;
export const GitToolsRemoteTagDeletionSchema = z
  .object({
    ...RemoteTagProtectionFields,
    remoteOid: StashOid.nullable(),
    purpose: z.literal("remote-tag-deletion"),
    status: BranchProtectionStatus,
    revision: Id.nullable(),
    reviewToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
  })
  .strict()
  .refine((page) => (page.status === "unknown") === (page.revision === null));
export const GitToolsRemoteTagDeletionResultSchema = z
  .object({
    ...RemoteTagProtectionFields,
    remoteOid: z.null(),
    purpose: z.literal("remote-tag-deletion"),
    selectedRemoteOid: StashOid,
    status: z.literal("unprotected"),
    revision: Id,
    effect: z.literal("deleted"),
  })
  .strict();
export type GitToolsRemoteTagDeletion = z.infer<typeof GitToolsRemoteTagDeletionSchema>;
export type GitToolsRemoteTagDeletionResult = z.infer<typeof GitToolsRemoteTagDeletionResultSchema>;
const CleanupEligibility = z.enum([
  "ready",
  "branch-absent",
  "base-absent",
  "base-is-candidate",
  "protection-unknown",
  "protected",
  "objects-unavailable",
  "not-merged",
]);
export const GitToolsRemoteBranchCleanupSchema = z
  .object({
    ...RemoteProtectionFields,
    remoteOid: StashOid.nullable(),
    baseRef: LocalBranchRef,
    baseOid: StashOid.nullable(),
    purpose: z.literal("remote-branch-cleanup"),
    status: BranchProtectionStatus,
    revision: Id.nullable(),
    eligibility: CleanupEligibility,
    reviewToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
  })
  .strict()
  .refine(
    (page) =>
      (page.status === "unknown") === (page.revision === null) &&
      (page.eligibility !== "ready" ||
        (page.remoteOid !== null &&
          page.baseOid !== null &&
          page.ref !== page.baseRef &&
          page.status === "unprotected" &&
          page.revision !== null)),
    "Remote cleanup eligibility is inconsistent",
  );
export const GitToolsRemoteBranchCleanupResultSchema = z
  .object({
    ...RemoteProtectionFields,
    remoteOid: z.null(),
    baseRef: LocalBranchRef,
    baseOid: StashOid,
    purpose: z.literal("remote-branch-cleanup"),
    selectedRemoteOid: StashOid,
    status: z.literal("unprotected"),
    revision: Id,
    effect: z.literal("deleted-merged-branch"),
  })
  .strict()
  .refine((result) => result.ref !== result.baseRef);
export type GitToolsRemoteBranchCleanup = z.infer<typeof GitToolsRemoteBranchCleanupSchema>;
export type GitToolsRemoteBranchCleanupResult = z.infer<
  typeof GitToolsRemoteBranchCleanupResultSchema
>;
const RemotePublicationFields = {
  workspaceId: Id,
  remote: Name,
  ref: GitToolsFullRefSchema,
  action: z.enum(["tagPublish", "remoteBranchDelete", "remoteTagDelete"]),
  localOid: StashOid.nullable(),
  remoteOid: StashOid.nullable(),
};
export const GitToolsRemotePublicationSchema = z
  .object({
    ...RemotePublicationFields,
    reviewToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
    eligibility: z.enum([
      "ready",
      "already-published",
      "remote-tag-exists",
      "remote-branch-absent",
      "remote-tag-absent",
    ]),
  })
  .strict()
  .refine((value) => {
    if (value.action !== "tagPublish") {
      let eligibility = "ready";
      if (value.remoteOid === null)
        eligibility =
          value.action === "remoteTagDelete" ? "remote-tag-absent" : "remote-branch-absent";
      return (
        value.ref.startsWith(value.action === "remoteTagDelete" ? "refs/tags/" : "refs/heads/") &&
        value.localOid === null &&
        value.eligibility === eligibility
      );
    }
    if (!value.ref.startsWith("refs/tags/") || value.localOid === null) return false;
    if (value.remoteOid === null) return value.eligibility === "ready";
    return (
      value.eligibility ===
      (value.remoteOid === value.localOid ? "already-published" : "remote-tag-exists")
    );
  }, "Remote publication selection is inconsistent");
export type GitToolsRemotePublication = z.infer<typeof GitToolsRemotePublicationSchema>;
export const GitToolsRemotePublicationResultSchema = z
  .object({
    ...RemotePublicationFields,
    selectedRemoteOid: StashOid.nullable(),
    effect: z.enum(["published", "already-published", "deleted"]),
  })
  .strict()
  .refine((value) => {
    if (value.effect === "deleted")
      return (
        (value.action === "remoteBranchDelete" || value.action === "remoteTagDelete") &&
        value.ref.startsWith(value.action === "remoteTagDelete" ? "refs/tags/" : "refs/heads/") &&
        value.localOid === null &&
        value.selectedRemoteOid !== null &&
        value.remoteOid === null
      );
    return (
      value.action === "tagPublish" &&
      value.ref.startsWith("refs/tags/") &&
      value.localOid !== null &&
      value.remoteOid === value.localOid &&
      (value.effect === "published"
        ? value.selectedRemoteOid === null
        : value.selectedRemoteOid === value.localOid)
    );
  }, "Remote publication result is inconsistent");
export type GitToolsRemotePublicationResult = z.infer<typeof GitToolsRemotePublicationResultSchema>;
const SettingsPrintable = z
  .string()
  .min(1)
  .refine((value) => !!value.trim() && !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value));
export const GitToolsSettingNameSchema = SettingsPrintable.max(256).refine(
  (value) => !/[<>]|:\/\/|[^\s:]+:[^\s@]+@/.test(value),
);
export const GitToolsSettingEmailSchema = SettingsPrintable.max(320).refine(
  (value) => !/[\s<>:/\\]/.test(value),
);
export const GitToolsSettingBranchSchema = z
  .string()
  .min(1)
  .max(245)
  .refine((value) => GitToolsFullRefSchema.safeParse(`refs/heads/${value}`).success);
const SettingsAutoCrlf = z.enum(["true", "false", "input"]);
const SettingsSafeCrlf = z.enum(["true", "false", "warn"]);
const settingFact = <T extends z.ZodType>(value: T) =>
  z.discriminatedUnion("status", [
    z.object({ status: z.literal("unset") }).strict(),
    z.object({ status: z.literal("value"), value }).strict(),
    z
      .object({ status: z.literal("unavailable"), reason: z.enum(["duplicate", "invalid"]) })
      .strict(),
  ]);
const settingRow = <K extends string, T extends z.ZodType>(key: K, value: T) =>
  z
    .object({
      key: z.literal(key),
      local: settingFact(value),
      worktree: settingFact(value).nullable(),
    })
    .strict();
export const GitToolsRepositorySettingRowSchema = z.discriminatedUnion("key", [
  settingRow("user.name", GitToolsSettingNameSchema),
  settingRow("user.email", GitToolsSettingEmailSchema),
  settingRow("core.autocrlf", SettingsAutoCrlf),
  settingRow("core.safecrlf", SettingsSafeCrlf),
  settingRow("init.defaultBranch", GitToolsSettingBranchSchema),
]);
export const GitToolsRepositorySettingsSchema = z
  .object({
    workspaceId: Id,
    scope: z.literal("repository-local"),
    settingsToken: Id,
    expiresAt: z.string().max(40).datetime({ offset: true }),
    worktreeStatus: z.enum(["disabled", "enabled", "unavailable"]),
    localIncludes: z.boolean(),
    worktreeIncludes: z.boolean().nullable(),
    rows: z.array(GitToolsRepositorySettingRowSchema).length(5),
  })
  .strict()
  .refine(
    (page) =>
      new Set(page.rows.map((row) => row.key)).size === 5 &&
      (page.worktreeStatus === "enabled"
        ? page.worktreeIncludes !== null && page.rows.every((row) => row.worktree !== null)
        : page.worktreeIncludes === null && page.rows.every((row) => row.worktree === null)),
    "Repository settings scopes or keys are inconsistent",
  );
export type GitToolsRepositorySettings = z.infer<typeof GitToolsRepositorySettingsSchema>;
export type GitToolsRepositorySettingRow = z.infer<typeof GitToolsRepositorySettingRowSchema>;
const settingPatch = <K extends string, T extends z.ZodType>(key: K, value: T) =>
  op("repositorySettingSet", { settingsToken: Id, key: z.literal(key), value: value.nullable() });
const RepositorySettingSet = z.discriminatedUnion("key", [
  settingPatch("user.name", GitToolsSettingNameSchema),
  settingPatch("user.email", GitToolsSettingEmailSchema),
  settingPatch("core.autocrlf", SettingsAutoCrlf),
  settingPatch("core.safecrlf", SettingsSafeCrlf),
  settingPatch("init.defaultBranch", GitToolsSettingBranchSchema),
]);
export const GitToolsOperationSchema = z.discriminatedUnion("kind", [
  op("remoteTagProtectionSet", {
    ...GitToolsRemoteTagProtectionKeySchema.shape,
    projectId: Id,
    remoteOid: StashOid,
    expectedRevision: Id.nullable(),
    reviewToken: Id,
    status: BranchProtectionStatus.exclude(["unknown"]),
    confirm: z.literal(true),
  }),
  op("remoteProtectionSet", {
    ...GitToolsRemoteProtectionKeySchema.shape,
    projectId: Id,
    remoteOid: StashOid,
    expectedRevision: Id.nullable(),
    reviewToken: Id,
    status: BranchProtectionStatus.exclude(["unknown"]),
    confirm: z.literal(true),
  }),
  op("projectGitPolicySet", {
    projectId: Id,
    expectedRevision: Id.nullable(),
    entries: ProjectGitPolicyEntries,
    confirm: z.literal(true),
  }),
  op("tagPublish", {
    remote: Name,
    ref: TagRef,
    reviewToken: Id,
    localOid: StashOid,
    confirm: z.literal(true),
  }),
  op("remoteBranchDelete", {
    remote: Name,
    ref: LocalBranchRef,
    reviewToken: Id,
    remoteOid: StashOid,
    confirm: z.literal(true),
  }),
  // Internal engine operation remains denied at the public release boundary.
  op("remoteTagDelete", {
    remote: Name,
    ref: TagRef,
    reviewToken: Id,
    remoteOid: StashOid,
    confirm: z.literal(true),
  }),
  op("remoteTagDeleteReviewed", {
    ...GitToolsRemoteTagProtectionKeySchema.shape,
    projectId: Id,
    remoteOid: StashOid,
    policyRevision: Id,
    reviewToken: Id,
    confirm: z.literal(true),
  }),
  op("remoteBranchDeleteReviewed", {
    ...GitToolsRemoteProtectionKeySchema.shape,
    projectId: Id,
    remoteOid: StashOid,
    policyRevision: Id,
    reviewToken: Id,
    confirm: z.literal(true),
  }),
  op("remoteBranchCleanupDelete", {
    ...GitToolsRemoteProtectionKeySchema.shape,
    projectId: Id,
    remoteOid: StashOid,
    baseRef: LocalBranchRef,
    baseOid: StashOid,
    policyRevision: Id,
    reviewToken: Id,
    confirm: z.literal(true),
  }),
  RepositorySettingSet,
  op("stage", { paths: Paths }),
  op("unstage", { paths: Paths }),
  op("stageHunks", {
    path: GitToolsPathSchema,
    hunkIds: z.array(Oid).min(1).max(100),
    diffToken: Oid,
  }),
  op("unstageHunks", {
    path: GitToolsPathSchema,
    hunkIds: z.array(Oid).min(1).max(100),
    diffToken: Oid,
  }),
  op("stageLines", {
    path: GitToolsPathSchema,
    lineIds: z.array(Oid).min(1).max(1000),
    diffToken: Oid,
  }),
  op("unstageLines", {
    path: GitToolsPathSchema,
    lineIds: z.array(Oid).min(1).max(1000),
    diffToken: Oid,
  }),
  op("discardLines", {
    path: GitToolsPathSchema,
    lineIds: z.array(Oid).min(1).max(1000),
    diffToken: Oid,
    confirm: z.literal(true),
  }),
  op("discardFile", { path: GitToolsPathSchema, diffToken: Oid, confirm: z.literal(true) }),
  op("commit", {
    summary: z
      .string()
      .min(1)
      .max(500)
      .refine((s) => !s.includes("\r") && !s.includes("\n") && !s.includes("\0") && !!s.trim()),
    body: z
      .string()
      .max(20000)
      .refine((s) => !s.includes("\0"))
      .optional(),
    amend: z.boolean().optional(),
  }),
  op("branchCreate", { name: GitToolsRefSchema, startPoint: GitToolsRefSchema.optional() }),
  op("branchRename", { name: GitToolsRefSchema, newName: GitToolsRefSchema }),
  op("branchDelete", {
    name: GitToolsRefSchema,
    force: z.boolean().optional(),
    confirm: z.boolean().optional(),
  }),
  op("branchTrackingSet", {
    branch: LocalBranchRef,
    branchOid: StashOid,
    upstream: TrackingRef,
    upstreamOid: StashOid,
    refsToken: StashOpaqueToken,
  }),
  op("branchTrackingClear", {
    branch: LocalBranchRef,
    branchOid: StashOid,
    refsToken: StashOpaqueToken,
    confirm: z.literal(true),
  }),
  op("submoduleCheckout", {
    moduleId: Id,
    modulesToken: Id,
    target: z.enum(["recorded", "index"]),
    targetOid: StashOid,
    confirm: z.literal(true),
  }),
  op("worktreeLock", { worktreeId: Id, worktreesToken: StashOpaqueToken }),
  op("worktreeUnlock", {
    worktreeId: Id,
    worktreesToken: StashOpaqueToken,
    confirm: z.literal(true),
  }),
  op("fetch", { remote: Name.optional(), prune: z.boolean().optional() }),
  op("merge", { ref: GitToolsRefSchema }),
  op("rebase", { ref: GitToolsRefSchema }),
  op("continue", { operation: z.enum(["merge", "rebase", "cherry-pick", "revert"]) }),
  op("abort", {
    operation: z.enum(["merge", "rebase", "cherry-pick", "revert"]),
    confirm: z.literal(true),
  }),
  op("cherryPick", {
    ref: GitToolsRefSchema,
    mainline: z.number().int().min(1).max(64).optional(),
  }),
  op("revert", { ref: GitToolsRefSchema, mainline: z.number().int().min(1).max(64).optional() }),
  op("reset", {
    ref: GitToolsRefSchema,
    mode: z.enum(["soft", "mixed", "hard"]),
    confirm: z.literal(true),
  }),
  op("stashCreate", {
    message: z
      .string()
      .max(500)
      .refine((s) => !hasControlCharacters(s))
      .optional(),
    includeUntracked: z.boolean().optional(),
  }),
  op("stashApply", { index: z.number().int().min(0).max(10000), oid: Oid }),
  op("stashPop", { index: z.number().int().min(0).max(10000), oid: Oid, confirm: z.literal(true) }),
  op("stashDrop", {
    index: z.number().int().min(0).max(10000),
    oid: Oid,
    confirm: z.literal(true),
  }),
  op("stashRecover", { candidateId: Id, scanToken: StashOpaqueToken, confirm: z.literal(true) }),
  op("tagCreate", {
    name: GitToolsRefSchema,
    ref: GitToolsRefSchema.optional(),
    message: z
      .string()
      .min(1)
      .max(2000)
      .refine((s) => !s.includes("\0"))
      .optional(),
  }),
  op("tagDelete", { name: GitToolsRefSchema, confirm: z.literal(true) }),
  op("reflogRestore", { oid: Oid, branch: GitToolsRefSchema }),
  op("remoteAdd", { name: Name, url: Url }),
  op("remoteSet", { name: Name, url: Url }),
  op("remoteRemove", { name: Name, confirm: z.literal(true) }),
  op("replayPlanSave", {
    previewId: Id,
    previewToken: ReplayToken,
    steps: z.array(GitReplayStepSchema).min(1).max(200),
  }),
  op("replayStart", { ...GitReplayGuard, confirm: z.literal(true) }),
  op("replayContinue", GitReplayOperationGuard),
  op("replaySkip", { ...GitReplayOperationGuard, commitId: ReplayToken, confirm: z.literal(true) }),
  op("replayKeepEmpty", {
    ...GitReplayOperationGuard,
    commitId: ReplayToken,
    confirm: z.literal(true),
  }),
  op("replayEditCommit", {
    ...GitReplayOperationGuard,
    ...GitReplayMessage,
    confirm: z.literal(true),
  }),
  op("replayAbort", { ...GitReplayOperationGuard, confirm: z.literal(true) }),
  op("replayDiscard", { ...GitReplayGuard, confirm: z.literal(true) }),
  op("conflictUseVersion", {
    path: GitToolsPathSchema,
    conflictToken: ReplayToken,
    versionId: ReplayToken,
    expectedFileRevision: z.string().nullable(),
    confirm: z.literal(true),
  }),
]);
export type GitToolsOperation = z.infer<typeof GitToolsOperationSchema>;
export const GitToolsQuerySchema = z.discriminatedUnion("kind", [
  z.discriminatedUnion("action", [
    op("remotePublicationPreview", { remote: Name, action: z.literal("tagPublish"), ref: TagRef }),
    op("remotePublicationPreview", {
      remote: Name,
      action: z.literal("remoteBranchDelete"),
      ref: LocalBranchRef,
    }),
    op("remotePublicationPreview", {
      remote: Name,
      action: z.literal("remoteTagDelete"),
      ref: TagRef,
    }),
  ]),
  op("repositorySettings", {}),
  op("projectGitPolicy", {}),
  // Additive: older hosts reject this kind and clients then offer only the copyable command.
  op("maintenance", {
    action: z.enum(["plan", "run", "status", "cancel"]),
    confirmation: z
      .object({
        repositoryPath: z.string().min(1).max(4096),
        commands: z.array(z.string().min(1).max(200)).min(1).max(8),
      })
      .strict()
      .optional(),
  }),
  op("remoteProtectionPreview", { remote: Name, ref: LocalBranchRef }),
  op("remoteTagProtectionPreview", { remote: Name, ref: TagRef }),
  op("remoteTagDeletionPreview", { remote: Name, ref: TagRef }),
  op("remoteBranchDeletionPreview", { remote: Name, ref: LocalBranchRef }),
  op("remoteBranchCleanupPreview", { remote: Name, ref: LocalBranchRef, baseRef: LocalBranchRef }),
  op("replayPreview", {
    upstream: GitToolsRefSchema,
    onto: GitToolsRefSchema.optional(),
    limit: z.number().int().min(1).max(200).optional(),
  }),
  op("replayInspect", { planId: Id.optional() }),
  op("conflictVersions", { path: GitToolsPathSchema }),
  op("snapshot", {}),
  op("diff", { path: GitToolsPathSchema, side: z.enum(["staged", "working"]) }),
  op("history", {
    ref: GitToolsRefSchema.optional(),
    path: GitToolsPathSchema.optional(),
    followRenames: z.boolean().optional(),
    limit: z.number().int().min(1).max(100).optional(),
    cursor: z.string().max(2048).optional(),
  }),
  op("blame", {
    path: GitToolsPathSchema,
    ref: GitToolsRefSchema.optional(),
    startLine: z.number().int().min(1).max(10000000).optional(),
    count: z.number().int().min(1).max(200).optional(),
  }),
  op("compare", {
    base: GitToolsRefSchema,
    head: GitToolsRefSchema,
    limit: z.number().int().min(1).max(100).optional(),
    cursor: z.string().max(2048).optional(),
  }),
  op("compareDiff", { base: GitToolsRefSchema, head: GitToolsRefSchema, path: GitToolsPathSchema }),
  op("commitFiles", { oid: Oid, parent: z.number().int().min(1).max(64).optional() }),
  op("commitFileDiff", {
    oid: Oid,
    parent: z.number().int().min(1).max(64).optional(),
    path: GitToolsPathSchema,
  }),
  op("stashDetails", { oid: StashOid }),
  op("stashFileDiff", {
    oid: StashOid,
    side: z.enum(["index", "working", "untracked"]),
    path: GitToolsPathSchema,
  }),
  op("stashRecoveryCandidates", {
    limit: z.number().int().min(1).max(100).optional(),
    cursor: StashOpaqueToken.optional(),
  }),
  op("refsDetails", {
    base: RefDetailsBase.optional(),
    limit: z.number().int().min(1).max(100).optional(),
    cursor: StashOpaqueToken.optional(),
  }),
  op("reflogDetails", {
    ref: z.union([z.literal("HEAD"), GitToolsFullRefSchema]).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    cursor: StashOpaqueToken.optional(),
  }),
  op("submodulesDetails", {
    limit: z.number().int().min(1).max(100).optional(),
    cursor: StashOpaqueToken.optional(),
  }),
  op("lfsDetails", {
    paths: z
      .array(GitToolsPathSchema)
      .min(1)
      .max(100)
      .refine((paths) => new Set(paths).size === paths.length, "LFS paths must be unique"),
  }),
  op("worktreesDetails", {
    limit: z.number().int().min(1).max(100).optional(),
    cursor: StashOpaqueToken.optional(),
  }),
]);
export type GitToolsQuery = z.infer<typeof GitToolsQuerySchema>;
export const GitToolsSnapshotSchema = z.object({
  workspaceId: Id,
  head: Oid.nullable(),
  branch: z.string().nullable(),
  stateToken: Oid,
  canManageNetwork: z.boolean().optional(),
  stagedCount: z.number().int().nonnegative(),
  files: z
    .array(
      z.object({
        path: z.string(),
        originalPath: z.string().optional(),
        indexStatus: z.string(),
        workingStatus: z.string(),
        conflict: z.boolean(),
      }),
    )
    .max(10000),
  branches: z
    .array(
      z.object({
        name: z.string(),
        oid: Oid,
        current: z.boolean(),
        remote: z.boolean(),
        checkedOutElsewhere: z.boolean().optional(),
      }),
    )
    .max(2000),
  stashes: z.array(z.object({ index: z.number(), oid: Oid, subject: z.string() })).max(500),
  tags: z.array(z.object({ name: z.string(), oid: Oid })).max(2000),
  remotes: z
    .array(z.object({ name: z.string(), fetchUrl: z.string(), pushUrl: z.string() }))
    .max(100),
  inProgress: z.enum(["merge", "rebase", "cherry-pick", "revert"]).nullable(),
  history: z
    .array(z.object({ oid: Oid, subject: z.string(), parents: z.array(Oid).max(64).optional() }))
    .max(100),
  reflog: z.array(z.object({ oid: Oid, selector: z.string(), subject: z.string() })).max(100),
});
export type GitToolsSnapshot = z.infer<typeof GitToolsSnapshotSchema>;
export const GitToolsChangedLineSchema = z.object({
  id: Oid,
  kind: z.enum(["add", "remove"]),
  text: z.string(),
  oldLine: z.number().int().positive().optional(),
  newLine: z.number().int().positive().optional(),
});
export type GitToolsChangedLine = z.infer<typeof GitToolsChangedLineSchema>;
export const GitToolsDiffSchema = z.object({
  workspaceId: Id,
  path: z.string(),
  side: z.enum(["staged", "working"]),
  text: z.string().max(1048576),
  diffToken: Oid,
  hunks: z
    .array(
      z.object({
        id: Oid,
        header: z.string(),
        lines: z.array(GitToolsChangedLineSchema).max(10000).optional(),
      }),
    )
    .max(1000),
});
export type GitToolsDiff = z.infer<typeof GitToolsDiffSchema>;
export const GitToolsHistoryPageSchema = z.object({
  workspaceId: Id,
  resolvedRef: Oid,
  entries: z
    .array(
      z.object({
        oid: Oid,
        parents: z.array(Oid).max(64),
        authorName: z.string().max(2000),
        authoredAt: z.number(),
        subject: z.string().max(2000),
        isOnBase: z.boolean().optional(),
        isOnRemote: z.boolean().optional(),
      }),
    )
    .max(100),
  nextCursor: z.string().max(2048).optional(),
  renameFollowing: z.enum(["followed", "not-followed"]),
});
export type GitToolsHistoryPage = z.infer<typeof GitToolsHistoryPageSchema>;
export const GitToolsBlameSchema = z.object({
  workspaceId: Id,
  path: z.string(),
  resolvedRef: Oid,
  lines: z
    .array(
      z.object({
        line: z.number().int().positive(),
        originalLine: z.number().int().positive(),
        oid: Oid,
        authorName: z.string().max(2000),
        authoredAt: z.number(),
        text: z.string(),
      }),
    )
    .max(200),
});
export type GitToolsBlame = z.infer<typeof GitToolsBlameSchema>;
export const GitToolsComparisonPageSchema = z.object({
  workspaceId: Id,
  baseOid: Oid,
  headOid: Oid,
  mergeBaseOid: Oid,
  files: z
    .array(
      z.object({
        path: z.string(),
        status: z.enum(["A", "M", "D", "T", "R"]),
        originalPath: z.string().optional(),
      }),
    )
    .max(100),
  nextCursor: z.string().max(2048).optional(),
});
export type GitToolsComparisonPage = z.infer<typeof GitToolsComparisonPageSchema>;
export const GitToolsCompareDiffSchema = z.object({
  workspaceId: Id,
  path: z.string(),
  baseOid: Oid,
  headOid: Oid,
  mergeBaseOid: Oid,
  text: z.string().max(1048576),
  file: ParsedDiffFileSchema.nullable().optional(),
});
export type GitToolsCompareDiff = z.infer<typeof GitToolsCompareDiffSchema>;
const CommitDetailBasis = {
  workspaceId: Id,
  oid: Oid,
  parents: z.array(Oid).max(64),
  parentOid: Oid.nullable(),
  parentIndex: z.number().int().min(1).max(64).nullable(),
  comparison: z.enum(["root", "first-parent", "selected-parent"]),
};
export const GitToolsCommitFilesSchema = z.object({
  ...CommitDetailBasis,
  files: z
    .array(
      z.object({
        path: z.string(),
        originalPath: z.string().optional(),
        status: z.enum(["A", "M", "D", "T", "R"]),
        additions: z.number().int().nonnegative().nullable(),
        deletions: z.number().int().nonnegative().nullable(),
        binary: z.boolean().nullable(),
      }),
    )
    .max(10000),
});
export type GitToolsCommitFiles = z.infer<typeof GitToolsCommitFilesSchema>;
export const GitToolsCommitFileDiffSchema = z.object({
  ...CommitDetailBasis,
  path: z.string(),
  originalPath: z.string().optional(),
  text: z.string().max(1048576),
  file: ParsedDiffFileSchema.nullable().optional(),
});
export type GitToolsCommitFileDiff = z.infer<typeof GitToolsCommitFileDiffSchema>;

export const GitToolsStashMembershipSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("listed"), index: z.number().int().min(0).max(10000) }).strict(),
  z.object({ kind: z.literal("absent") }).strict(),
  z
    .object({
      kind: z.literal("ambiguous"),
      indices: z
        .array(z.number().int().min(0).max(10000))
        .min(2)
        .max(500)
        .refine((indices) => new Set(indices).size === indices.length),
    })
    .strict(),
]);
export type GitToolsStashMembership = z.infer<typeof GitToolsStashMembershipSchema>;
export const GitToolsStashBasisSchema = z
  .object({
    fromOid: StashOid.nullable(),
    toOid: StashOid.nullable(),
    comparison: z.enum(["parent", "root"]),
  })
  .strict()
  .refine((basis) =>
    basis.comparison === "root"
      ? basis.fromOid === null
      : basis.fromOid !== null && basis.toOid !== null,
  );
export type GitToolsStashBasis = z.infer<typeof GitToolsStashBasisSchema>;
const StashSide = z.enum(["index", "working", "untracked"]);
const StashClassification = z.enum(["stash", "stash-shaped-candidate"]);
const StashSubject = z
  .string()
  .max(4096)
  .refine((subject) => {
    if (hasControlCharacters(subject) || subject.includes(String.fromCharCode(127))) return false;
    for (const raw of subject.match(/[a-z][a-z0-9+.-]*:\/\/[^\s]+/gi) ?? []) {
      try {
        const url = new URL(raw);
        if (url.username || url.password || url.search || url.hash) return false;
      } catch {
        return false;
      }
    }
    return true;
  });
const StashCreatedAt = z.iso.datetime({ offset: true }).max(40);
const StashFileMetadata = GitToolsCommitFilesSchema.shape.files.element.extend({
  path: GitToolsPathSchema,
  originalPath: GitToolsPathSchema.optional(),
});
export const GitToolsStashComponentSchema = z
  .object({
    side: StashSide,
    presence: z.enum(["present", "absent"]),
    basis: GitToolsStashBasisSchema,
    files: z.array(StashFileMetadata).max(10000),
  })
  .strict();
export type GitToolsStashComponent = z.infer<typeof GitToolsStashComponentSchema>;
export const GitToolsStashDetailsSchema = z
  .object({
    workspaceId: Id,
    oid: StashOid,
    membership: GitToolsStashMembershipSchema,
    subject: StashSubject.nullable(),
    createdAt: StashCreatedAt.nullable(),
    classification: StashClassification,
    parents: z
      .object({
        baseOid: StashOid,
        indexOid: StashOid,
        workingOid: StashOid,
        untrackedOid: StashOid.nullable(),
      })
      .strict(),
    components: z.array(GitToolsStashComponentSchema).length(3),
  })
  .strict()
  .superRefine((details, context) => {
    const { parents } = details;
    if (parents.workingOid !== details.oid)
      context.addIssue({
        code: "custom",
        message: "Working identity must match selected stash",
        path: ["parents", "workingOid"],
      });
    const sides = new Set(details.components.map((component) => component.side));
    if (sides.size !== 3)
      context.addIssue({
        code: "custom",
        message: "Each stash component must occur once",
        path: ["components"],
      });
    details.components.forEach((component, index) => {
      const untracked = component.side === "untracked";
      const trackedFromOid = component.side === "index" ? parents.baseOid : parents.indexOid;
      const trackedToOid = component.side === "index" ? parents.indexOid : parents.workingOid;
      const fromOid = untracked ? null : trackedFromOid;
      const toOid = untracked ? parents.untrackedOid : trackedToOid;
      const absent = untracked && parents.untrackedOid === null;
      if (
        component.basis.fromOid !== fromOid ||
        component.basis.toOid !== toOid ||
        component.basis.comparison !== (untracked ? "root" : "parent") ||
        component.presence !== (absent ? "absent" : "present") ||
        (absent && component.files.length !== 0)
      )
        context.addIssue({
          code: "custom",
          message: "Stash component basis or presence is inconsistent",
          path: ["components", index],
        });
    });
  });
export type GitToolsStashDetails = z.infer<typeof GitToolsStashDetailsSchema>;
export const GitToolsStashFileDiffSchema = z
  .object({
    workspaceId: Id,
    oid: StashOid,
    side: StashSide,
    path: GitToolsPathSchema,
    originalPath: GitToolsPathSchema.optional(),
    basis: GitToolsStashBasisSchema,
    text: z.string().max(1048576),
    file: ParsedDiffFileSchema.nullable().optional(),
    binary: z.boolean().nullable(),
  })
  .strict()
  .refine(
    (diff) =>
      diff.basis.toOid !== null &&
      (diff.side !== "working" || diff.basis.toOid === diff.oid) &&
      diff.basis.comparison === (diff.side === "untracked" ? "root" : "parent") &&
      (!diff.file ||
        (diff.file.path === diff.path &&
          (diff.file.oldPath === undefined || diff.file.oldPath === diff.originalPath))),
  );
export type GitToolsStashFileDiff = z.infer<typeof GitToolsStashFileDiffSchema>;
export const GitToolsStashRecoveryCandidateSchema = z
  .object({
    candidateId: Id,
    oid: StashOid,
    subject: StashSubject.nullable(),
    createdAt: StashCreatedAt.nullable(),
    classification: StashClassification,
  })
  .strict();
export type GitToolsStashRecoveryCandidate = z.infer<typeof GitToolsStashRecoveryCandidateSchema>;
export const GitToolsStashRecoveryCandidatesSchema = z
  .object({
    workspaceId: Id,
    entries: z.array(GitToolsStashRecoveryCandidateSchema).max(100),
    scanToken: StashOpaqueToken,
    expiresAtMs: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    nextCursor: StashOpaqueToken.optional(),
    coverage: z.enum(["complete", "partial"]),
    stoppedBy: z.enum(["end", "candidate-limit", "output-limit", "time-limit"]),
    scannedCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  })
  .strict()
  .refine(
    (page) =>
      (page.coverage === "complete"
        ? page.stoppedBy === "end" && page.nextCursor === undefined
        : page.stoppedBy !== "end") &&
      page.scannedCount >= page.entries.length &&
      new Set(page.entries.map((entry) => entry.candidateId)).size === page.entries.length,
  );
export type GitToolsStashRecoveryCandidates = z.infer<typeof GitToolsStashRecoveryCandidatesSchema>;
export const GitToolsStashRecoverySchema = z
  .object({
    oid: StashOid,
    membership: GitToolsStashMembershipSchema,
    effect: z.enum(["stored", "already-listed"]),
  })
  .strict()
  .refine((result) => result.membership.kind !== "absent");
export type GitToolsStashRecovery = z.infer<typeof GitToolsStashRecoverySchema>;
const RefCount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const GitToolsBranchProtectionSchema = z
  .object({
    status: BranchProtectionStatus,
    source: z.enum(["project-policy", "forge-policy"]).nullable(),
    revision: StashOpaqueToken.nullable(),
  })
  .strict()
  .refine((protection) =>
    protection.status === "unknown"
      ? protection.source === null && protection.revision === null
      : protection.source !== null && protection.revision !== null,
  );
export type GitToolsBranchProtection = z.infer<typeof GitToolsBranchProtectionSchema>;
export const GitToolsRefDetailsSchema = z
  .object({
    ref: GitToolsFullRefSchema,
    kind: z.enum(["local", "remote", "tag"]),
    oid: StashOid,
    objectType: z.enum(["commit", "tag", "tree", "blob"]),
    commitOid: StashOid.nullable(),
    symbolicTarget: GitToolsFullRefSchema.nullable(),
    upstream: z
      .object({
        ref: TrackingRef,
        status: z.enum(["resolved", "missing"]),
        oid: StashOid.nullable(),
        ahead: RefCount.nullable(),
        behind: RefCount.nullable(),
      })
      .strict()
      .nullable(),
    comparison: z
      .object({ ahead: RefCount, behind: RefCount, mergeBaseOid: StashOid.nullable() })
      .strict()
      .nullable(),
    occupancy: z.object({ current: z.boolean(), elsewhere: z.boolean() }).strict(),
    protection: GitToolsBranchProtectionSchema,
  })
  .strict()
  .superRefine((row, context) => {
    const prefixes = { local: "refs/heads/", remote: "refs/remotes/", tag: "refs/tags/" };
    const prefix = prefixes[row.kind];
    if (!row.ref.startsWith(prefix))
      context.addIssue({ code: "custom", message: "Ref kind must match namespace" });
    if (row.objectType === "commit" && row.commitOid !== row.oid)
      context.addIssue({ code: "custom", message: "Commit identity is inconsistent" });
    if ((row.objectType === "tree" || row.objectType === "blob") && row.commitOid !== null)
      context.addIssue({
        code: "custom",
        message: "Noncommit object cannot supply a commit identity",
      });
    if (
      (row.commitOid === null && row.comparison !== null) ||
      (row.kind !== "local" && row.upstream !== null)
    )
      context.addIssue({ code: "custom", message: "Unavailable or inapplicable ref facts" });
    if (
      row.upstream &&
      (row.upstream.status === "missing"
        ? row.upstream.oid !== null || row.upstream.ahead !== null || row.upstream.behind !== null
        : row.upstream.oid === null || row.upstream.ahead === null || row.upstream.behind === null)
    )
      context.addIssue({ code: "custom", message: "Upstream resolution facts are inconsistent" });
  });
export type GitToolsRefDetails = z.infer<typeof GitToolsRefDetailsSchema>;
export const GitToolsRefsDetailsSchema = z
  .object({
    workspaceId: Id,
    base: z.object({ ref: RefDetailsBase.nullable(), oid: StashOid.nullable() }).strict(),
    coverage: z.literal("heads-remotes-tags"),
    totalCount: z.number().int().min(0).max(10000),
    rows: z.array(GitToolsRefDetailsSchema).max(100),
    refsToken: StashOpaqueToken,
    nextCursor: StashOpaqueToken.optional(),
  })
  .strict()
  .refine(
    (page) =>
      page.totalCount >= page.rows.length &&
      new Set(page.rows.map((row) => row.ref)).size === page.rows.length &&
      (page.base.oid !== null || page.rows.every((row) => row.comparison === null)),
  );
export type GitToolsRefsDetails = z.infer<typeof GitToolsRefsDetailsSchema>;
export const GitToolsReflogDetailsSchema = z
  .object({
    workspaceId: Id,
    ref: z.union([z.literal("HEAD"), GitToolsFullRefSchema]),
    resolvedOid: StashOid.nullable(),
    entries: z
      .array(
        z
          .object({
            entryId: Id,
            oid: StashOid,
            selector: z
              .string()
              .min(1)
              .max(512)
              .refine((value) => !hasControlCharacters(value)),
            subject: StashSubject.nullable(),
            createdAt: StashCreatedAt.nullable(),
          })
          .strict(),
      )
      .max(100),
    coverage: z.enum(["complete", "bounded"]),
    totalObserved: z.number().int().min(0).max(10000),
    reflogToken: StashOpaqueToken,
    nextCursor: StashOpaqueToken.optional(),
  })
  .strict()
  .refine(
    (page) =>
      page.totalObserved >= page.entries.length &&
      new Set(page.entries.map((entry) => entry.entryId)).size === page.entries.length &&
      new Set(page.entries.map((entry) => entry.selector)).size === page.entries.length &&
      page.entries.every(
        (entry) =>
          entry.selector.startsWith(page.ref + "@{") &&
          /^\d+\}$/.test(entry.selector.slice((page.ref + "@{").length)),
      ),
  );
export type GitToolsReflogDetails = z.infer<typeof GitToolsReflogDetailsSchema>;
export const GitToolsWorktreeDetailsSchema = z
  .object({
    workspaceId: Id,
    worktreeId: Id,
    name: z.string().max(4096),
    kind: z.enum(["main", "linked"]),
    branch: LocalBranchRef.nullable(),
    head: StashOid.nullable(),
    managed: z.boolean(),
    locked: z.boolean(),
    prunable: z.boolean(),
    missing: z.boolean(),
    dirty: z.boolean().nullable(),
  })
  .strict()
  .refine((row) => !row.missing || row.dirty === null, "Missing worktree status is unavailable");
export type GitToolsWorktreeDetails = z.infer<typeof GitToolsWorktreeDetailsSchema>;
export const GitToolsWorktreesDetailsSchema = z
  .object({
    workspaceId: Id,
    coverage: z.literal("registered-and-admitted"),
    omittedExternal: z.boolean(),
    totalCount: z.number().int().min(0).max(1000),
    rows: z.array(GitToolsWorktreeDetailsSchema).max(100),
    worktreesToken: StashOpaqueToken,
    nextCursor: StashOpaqueToken.optional(),
  })
  .strict()
  .refine(
    (page) =>
      page.totalCount >= page.rows.length &&
      new Set(page.rows.map((row) => row.workspaceId)).size === page.rows.length,
    "Worktree page must preserve distinct registered workspace identities and counts",
  );
export type GitToolsWorktreesDetails = z.infer<typeof GitToolsWorktreesDetailsSchema>;
const SubmoduleDisplay = StashSubject.refine((value) => value.length > 0);
const SubmoduleIndexEntry = z
  .object({
    stage: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    mode: z.enum(["100644", "100755", "120000", "160000"]),
    oid: StashOid,
  })
  .strict();
export const GitToolsSubmoduleDetailsSchema = z
  .object({
    moduleId: Id,
    path: GitToolsPathSchema,
    name: SubmoduleDisplay.nullable(),
    recordedOid: StashOid.nullable(),
    index: z.array(SubmoduleIndexEntry).max(3),
    indexConflicted: z.boolean(),
    checkout: z.enum(["absent", "present", "unavailable"]),
    currentOid: StashOid.nullable(),
    dirty: z.boolean().nullable(),
    configuredBranch: SubmoduleDisplay.nullable(),
    updateMode: z.enum(["checkout", "rebase", "merge", "none"]).nullable(),
  })
  .strict()
  .refine((row) => {
    const stages = new Set(row.index.map((entry) => entry.stage));
    return (
      stages.size === row.index.length &&
      (!stages.has(0) || stages.size === 1) &&
      (row.name !== null || (row.configuredBranch === null && row.updateMode === null)) &&
      row.indexConflicted === row.index.some((entry) => entry.stage !== 0) &&
      (row.checkout === "present"
        ? row.dirty !== null
        : row.dirty === null && row.currentOid === null)
    );
  }, "Submodule observation facts are inconsistent");
export type GitToolsSubmoduleDetails = z.infer<typeof GitToolsSubmoduleDetailsSchema>;
export const GitToolsSubmodulesDetailsSchema = z
  .object({
    workspaceId: Id,
    modulesToken: Id,
    rows: z.array(GitToolsSubmoduleDetailsSchema).max(100),
    totalCount: z.number().int().min(0).max(1000),
    coverage: z.literal("parent-recorded"),
    nextCursor: StashOpaqueToken.optional(),
  })
  .strict()
  .refine(
    (page) =>
      page.totalCount >= page.rows.length &&
      new Set(page.rows.map((row) => row.moduleId)).size === page.rows.length &&
      new Set(page.rows.map((row) => row.path)).size === page.rows.length,
    "Submodule page must retain distinct parent paths and selected identities",
  );
export type GitToolsSubmodulesDetails = z.infer<typeof GitToolsSubmodulesDetailsSchema>;

const LfsSha256 = z.string().regex(/^[a-f0-9]{64}$/);
const LfsDecimalSize = z
  .string()
  .regex(/^(?:0|[1-9][0-9]{0,18})$/)
  .refine(
    (value) => value.length < 19 || value <= "9223372036854775807",
    "LFS size exceeds the exact supported range",
  );
const LfsFilterFact = z
  .object({
    attribute: z.enum(["lfs", "other"]),
    reported: z.enum(["lfs", "set", "unset", "unspecified", "other"]),
  })
  .strict()
  .refine((fact) => (fact.attribute === "lfs") === (fact.reported === "lfs"));
export const GitToolsLfsPointerSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("empty") }).strict(),
  z.object({ kind: z.literal("not-pointer") }).strict(),
  z
    .object({
      kind: z.literal("unverified-pointer"),
      reason: z.enum([
        "incomplete",
        "oversized",
        "encoding",
        "syntax",
        "version",
        "hash",
        "size",
        "extension",
      ]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("pointer"),
      oid: LfsSha256,
      size: LfsDecimalSize,
      canonical: z.boolean(),
      extensions: z
        .array(
          z
            .object({
              key: z
                .string()
                .max(128)
                .regex(/^ext-[0-9]-[a-z0-9.-]+$/),
              oid: LfsSha256,
            })
            .strict(),
        )
        .max(10)
        .refine(
          (items) => new Set(items.map((item) => item.key[4])).size === items.length,
          "LFS extension priorities must be unique",
        ),
    })
    .strict(),
]);
export type GitToolsLfsPointer = z.infer<typeof GitToolsLfsPointerSchema>;
function lfsPointerFitsBytes(fact: { pointer: GitToolsLfsPointer; byteLength: string }): boolean {
  if (fact.pointer.kind === "empty") return fact.byteLength === "0";
  if (fact.pointer.kind === "pointer")
    return Number(fact.byteLength) > 0 && Number(fact.byteLength) < 1024;
  return true;
}
const LfsIndex = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("absent") }).strict(),
    z.object({ kind: z.literal("conflicted") }).strict(),
    z
      .object({ kind: z.literal("non-regular"), oid: StashOid, mode: z.enum(["120000", "160000"]) })
      .strict(),
    z
      .object({
        kind: z.literal("blob"),
        oid: StashOid,
        mode: z.enum(["100644", "100755"]),
        byteLength: LfsDecimalSize,
        pointer: GitToolsLfsPointerSchema,
      })
      .strict(),
  ])
  .refine((fact) => fact.kind !== "blob" || lfsPointerFitsBytes(fact));
const emptyLfsSha256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
const LfsWorking = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("absent") }).strict(),
    z.object({ kind: z.literal("non-regular") }).strict(),
    z
      .object({
        kind: z.literal("file"),
        byteLength: LfsDecimalSize,
        completeSha256: LfsSha256.nullable(),
        pointer: GitToolsLfsPointerSchema,
        hashStatus: z.enum(["complete", "bounded"]),
      })
      .strict(),
  ])
  .refine(
    (fact) =>
      fact.kind !== "file" ||
      (lfsPointerFitsBytes(fact) &&
        (fact.hashStatus === "complete"
          ? fact.completeSha256 !== null &&
            Number(fact.byteLength) <= 32 * 1024 * 1024 &&
            (fact.byteLength !== "0" ||
              (fact.completeSha256 === emptyLfsSha256 && fact.pointer.kind === "empty"))
          : fact.completeSha256 === null)),
  );
const LfsFileFacts = z
  .object({
    path: GitToolsPathSchema,
    attributes: z.object({ working: LfsFilterFact, index: LfsFilterFact }).strict(),
    index: LfsIndex,
    working: LfsWorking,
    content: z.enum([
      "ordinary",
      "pointer-like",
      "pointer",
      "hydrated",
      "modified",
      "missing",
      "unverified",
    ]),
  })
  .strict();
type LfsFileFacts = z.infer<typeof LfsFileFacts>;
function lfsHydrationMatches(row: LfsFileFacts): boolean {
  if (
    row.attributes.index.attribute !== "lfs" ||
    row.index.kind !== "blob" ||
    row.working.kind !== "file" ||
    row.working.hashStatus !== "complete"
  )
    return false;
  const pointer = row.index.pointer;
  if (pointer.kind === "empty")
    return (
      row.working.byteLength === "0" &&
      row.working.pointer.kind === "empty" &&
      row.working.completeSha256 === emptyLfsSha256
    );
  return (
    pointer.kind === "pointer" &&
    pointer.extensions.length === 0 &&
    row.working.byteLength === pointer.size &&
    row.working.completeSha256 === pointer.oid
  );
}
function lfsPointersMatch(index: GitToolsLfsPointer, working: GitToolsLfsPointer): boolean {
  return (
    index.kind === "pointer" &&
    working.kind === "pointer" &&
    index.oid === working.oid &&
    index.size === working.size &&
    index.extensions.length === working.extensions.length &&
    index.extensions.every((item) =>
      working.extensions.some((other) => item.key === other.key && item.oid === other.oid),
    )
  );
}
function lfsModifiedMatches(row: LfsFileFacts): boolean {
  if (row.index.kind !== "blob" || row.working.kind !== "file") return false;
  const pointer = row.index.pointer;
  if (pointer.kind === "empty")
    return row.working.byteLength !== "0" || row.working.pointer.kind !== "empty";
  return (
    pointer.kind === "pointer" &&
    pointer.extensions.length === 0 &&
    row.working.pointer.kind !== "pointer" &&
    (row.working.byteLength !== pointer.size ||
      (row.working.hashStatus === "complete" && row.working.completeSha256 !== pointer.oid))
  );
}
function lfsContentMatches(row: LfsFileFacts): boolean {
  if (row.content === "unverified") return true;
  if (row.content === "hydrated") return lfsHydrationMatches(row);
  if (row.content === "missing")
    return row.attributes.index.attribute === "lfs" && row.working.kind === "absent";
  const hasPointer =
    (row.index.kind === "blob" && row.index.pointer.kind === "pointer") ||
    (row.working.kind === "file" && row.working.pointer.kind === "pointer");
  if (row.content === "ordinary" || row.content === "pointer-like")
    return (
      row.attributes.index.attribute === "other" &&
      (row.content === "pointer-like" ? hasPointer : !hasPointer)
    );
  if (
    row.attributes.index.attribute !== "lfs" ||
    row.index.kind !== "blob" ||
    row.working.kind !== "file"
  )
    return false;
  if (row.content === "pointer") return lfsPointersMatch(row.index.pointer, row.working.pointer);
  return lfsModifiedMatches(row);
}
export const GitToolsLfsFileDetailsSchema = LfsFileFacts.refine(
  lfsContentMatches,
  "LFS content facts are inconsistent",
);
export type GitToolsLfsFileDetails = z.infer<typeof GitToolsLfsFileDetailsSchema>;
export const GitToolsLfsDetailsSchema = z
  .object({
    workspaceId: Id,
    rows: z.array(GitToolsLfsFileDetailsSchema).min(1).max(100),
    attributeScope: z.literal("repository-local"),
    network: z.literal("not-contacted"),
    tool: z.object({ status: z.literal("unprobed"), version: z.null() }).strict(),
  })
  .strict()
  .refine(
    (page) =>
      new Set(page.rows.map((row) => row.path)).size === page.rows.length &&
      page.rows.reduce(
        (sum, row) =>
          sum +
          (row.working.kind === "file" && row.working.hashStatus === "complete"
            ? Number(row.working.byteLength)
            : 0),
        0,
      ) <=
        64 * 1024 * 1024,
    "LFS page paths and complete hash bounds are inconsistent",
  );
export type GitToolsLfsDetails = z.infer<typeof GitToolsLfsDetailsSchema>;

const MaintenanceCount = z.number().int().min(0).max(1_000_000_000);
const MaintenanceMeasure = z
  .object({
    mutableEntries: MaintenanceCount,
    objectEntries: MaintenanceCount,
    /** True when the count stopped at the scan budget. */
    truncated: z.boolean(),
  })
  .strict();
/** Safe repository maintenance state. Reading it never changes the repository. */
export const GitToolsMaintenanceSchema = z
  .object({
    purpose: z.literal("repository-maintenance"),
    state: z.enum(["idle", "running", "completed", "failed", "cancelled"]),
    repositoryPath: z.string().min(1).max(4096),
    /** The exact commands a confirmed run will execute, in order. */
    commands: z.array(z.string().min(1).max(200)).max(8),
    steps: z
      .array(
        z
          .object({
            command: z.string().min(1).max(200),
            status: z.enum(["pending", "running", "ok", "failed", "skipped"]),
          })
          .strict(),
      )
      .max(8),
    before: MaintenanceMeasure.nullable(),
    after: MaintenanceMeasure.nullable(),
    /** Linked worktrees whose folder is missing; `git worktree prune` removes their registration. */
    prunableWorktrees: z.number().int().min(0).max(1_000_000).optional(),
    failureCode: z
      .string()
      .regex(/^GIT_TOOLS_[A-Z_]{1,80}$/u)
      .optional(),
  })
  .strict();
export type GitToolsMaintenance = z.infer<typeof GitToolsMaintenanceSchema>;

export const GitToolsReadRequestSchema = z
  .object({
    type: z.literal("git.tools.read.request"),
    requestId: Id,
    workspaceId: Id,
    query: GitToolsQuerySchema,
  })
  .strict();
export const GitToolsExecuteRequestSchema = z
  .object({
    type: z.literal("git.tools.execute.request"),
    requestId: Id,
    workspaceId: Id,
    operation: GitToolsOperationSchema,
    expectedHead: Oid.nullable(),
    expectedState: Oid,
  })
  .strict();
export const GitToolsReadResponseSchema = z.object({
  type: z.literal("git.tools.read.response"),
  payload: z.object({
    requestId: Id,
    workspaceId: Id,
    result: z.union([
      GitToolsSnapshotSchema,
      GitToolsDiffSchema,
      GitToolsHistoryPageSchema,
      GitToolsBlameSchema,
      GitToolsComparisonPageSchema,
      GitToolsCompareDiffSchema,
      GitToolsCommitFilesSchema,
      GitToolsCommitFileDiffSchema,
      GitReplayStateSchema,
      GitReplayPreviewSchema,
      GitConflictVersionsSchema,
      GitToolsStashDetailsSchema,
      GitToolsStashFileDiffSchema,
      GitToolsStashRecoveryCandidatesSchema,
      GitToolsRefsDetailsSchema,
      GitToolsReflogDetailsSchema,
      GitToolsWorktreesDetailsSchema,
      GitToolsSubmodulesDetailsSchema,
      GitToolsLfsDetailsSchema,
      GitToolsRepositorySettingsSchema,
      GitToolsProjectGitPolicySchema,
      GitToolsMaintenanceSchema,
      GitToolsRemotePublicationSchema,
      GitToolsRemoteProtectionSchema,
      GitToolsRemoteTagProtectionSchema,
      GitToolsRemoteTagDeletionSchema,
      GitToolsRemoteBranchDeletionSchema,
      GitToolsRemoteBranchCleanupSchema,
    ]),
  }),
});
export const GitToolsExecuteResponseSchema = z.object({
  type: z.literal("git.tools.execute.response"),
  payload: z.object({
    requestId: Id,
    workspaceId: Id,
    snapshot: GitToolsSnapshotSchema,
    outcome: z.enum(["completed", "conflicts"]),
    replay: GitReplayStateSchema.optional(),
    stashRecovery: GitToolsStashRecoverySchema.optional(),
    submodules: GitToolsSubmodulesDetailsSchema.optional(),
    repositorySettings: GitToolsRepositorySettingsSchema.optional(),
    projectGitPolicy: GitToolsProjectGitPolicySchema.refine(
      (page) => page.revision !== null,
    ).optional(),
    remotePublication: GitToolsRemotePublicationResultSchema.optional(),
    remoteProtection: GitToolsRemoteProtectionResultSchema.optional(),
    remoteTagProtection: GitToolsRemoteTagProtectionResultSchema.optional(),
    remoteTagDeletion: GitToolsRemoteTagDeletionResultSchema.optional(),
    remoteBranchDeletion: GitToolsRemoteBranchDeletionResultSchema.optional(),
    remoteBranchCleanup: GitToolsRemoteBranchCleanupResultSchema.optional(),
  }),
});
