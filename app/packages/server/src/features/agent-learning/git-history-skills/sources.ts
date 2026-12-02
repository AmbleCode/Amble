import path from "node:path";
import type {
  SetupImportPreview,
  SetupImportRequest,
  SetupImportResult,
} from "@getpaseo/protocol/setup-import";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
} from "../../../server/orchestration-skills/index.js";
import {
  GIT_HISTORY_SKILL_LIMITS,
  fail,
  type GitHistoryCommit,
  type GitHistoryCommitFile,
  type GitHistoryRangeQuery,
  type GitHistoryRangeSnapshot,
  type GitHistorySkillTargetRef,
  type GitHistorySkillsAccess,
  type GitHistorySkillsPorts,
} from "./contracts.js";

const OID = /^[a-f0-9]{40,64}$/u;
const STATUS = new Set(["added", "modified", "deleted", "renamed", "type-changed"]);

const normalize = (value: string) => (process.platform === "win32" ? value.toLowerCase() : value);

function sameProjectDestination(
  access: GitHistorySkillsAccess,
  project: SkillCatalogProject,
): boolean {
  return (
    !!access.projectId &&
    project.projectId === access.projectId &&
    !!access.root &&
    path.isAbsolute(access.root) &&
    !!access.projectRoot &&
    path.isAbsolute(access.projectRoot) &&
    normalize(path.resolve(project.rootPath)) === normalize(path.resolve(access.projectRoot))
  );
}

export interface GitHistoryRangeCommit {
  oid: string;
  parents: readonly string[];
  subject: string;
  authoredAt: number;
}

export interface GitHistoryRangeCommitList {
  baseOid: string;
  headOid: string;
  mergeBaseOid: string | null;
  commits: readonly GitHistoryRangeCommit[];
  truncated: boolean;
  sourceGeneration?: string;
}

export interface GitHistoryCommitFileList {
  files: readonly GitHistoryCommitFile[];
  truncated: boolean;
}

/**
 * Narrow bridge for the coordinator's existing authorized Git read owner.
 * `listCommits` must resolve both refs itself; `listCommitFiles` must bound output.
 */
export interface GitHistoryRangeReadOwner {
  listCommits(
    access: GitHistorySkillsAccess,
    query: { base: string; head: string; limit: number },
  ): Promise<GitHistoryRangeCommitList>;
  listCommitFiles(
    access: GitHistorySkillsAccess,
    oid: string,
    limit: number,
  ): Promise<GitHistoryCommitFileList>;
}

export interface GitHistorySkillImportOwner {
  preview(input: SetupImportRequest): Promise<SetupImportPreview>;
  apply(input: SetupImportRequest, expectedRevision: string): Promise<SetupImportResult>;
}

export interface GitHistorySkillSourcePorts {
  range: GitHistorySkillsPorts["readRange"];
  catalog: Pick<OrchestrationSkills, "readCatalog">;
  imports: GitHistorySkillImportOwner;
  /** Existing registered-project owner; must be resolved again for each request. */
  resolveProject(projectId: string): Promise<SkillCatalogProject | undefined>;
}

function admittedOid(value: unknown): string {
  if (typeof value !== "string" || !OID.test(value)) fail("SOURCE_INVALID");
  return value;
}

/**
 * Production composition for the two existing owners. The reviewed
 * `SetupImportService` remains the only writer and keeps its own provenance,
 * authorization, revision guard and exclusive-create behavior.
 */
export function createGitHistorySkillsFromOwners(
  deps: GitHistorySkillSourcePorts,
): GitHistorySkillsPorts {
  return {
    readRange: deps.range,
    async readSkill(access, target: GitHistorySkillTargetRef) {
      if (!access.current() || !(await access.authorize()) || !access.current()) fail("DENIED");
      const project = await deps.resolveProject(access.projectId);
      if (!project || !sameProjectDestination(access, project)) fail("PROJECT_MISMATCH");
      const detail = await deps.catalog.readCatalog(
        `${target.target}:${target.namespace}`,
        project,
      );
      if (!access.current()) fail("DENIED");
      return detail ? { revision: detail.revision } : null;
    },
    async previewImport(access, request) {
      if (!access.current() || !(await access.authorize()) || !access.current()) fail("DENIED");
      const project = await deps.resolveProject(request.projectId);
      if (!project || !sameProjectDestination(access, project)) fail("PROJECT_MISMATCH");
      return deps.imports.preview(request);
    },
    async importSkill(access, request, expectedRevision) {
      if (!access.current() || !(await access.authorize(true)) || !access.current()) fail("DENIED");
      const project = await deps.resolveProject(request.projectId);
      if (!project || !sameProjectDestination(access, project)) fail("PROJECT_MISMATCH");
      return deps.imports.apply(request, expectedRevision);
    },
  };
}

/**
 * Bounded per-commit read composition. Ref resolution, path authorization and
 * Git execution stay with the supplied existing owner; this function only checks
 * its returned shape against the feature limits before use.
 */
export function createGitHistoryRangeReader(
  owner: GitHistoryRangeReadOwner,
): GitHistorySkillsPorts["readRange"] {
  return async (access, query: GitHistoryRangeQuery): Promise<GitHistoryRangeSnapshot> => {
    if (!access.current() || !(await access.authorize()) || !access.current()) fail("DENIED");
    const range = await owner.listCommits(access, {
      base: query.base,
      head: query.head,
      limit: query.maxCommits,
    });
    if (
      !range ||
      !Array.isArray(range.commits) ||
      range.commits.length > query.maxCommits ||
      typeof range.truncated !== "boolean"
    )
      fail("SOURCE_INVALID");
    const baseOid = admittedOid(range.baseOid);
    const headOid = admittedOid(range.headOid);
    const mergeBaseOid = range.mergeBaseOid === null ? null : admittedOid(range.mergeBaseOid);
    const commits: GitHistoryCommit[] = [];
    let filesRead = 0;
    for (const summary of range.commits) {
      if (access.signal?.aborted) fail("CANCELED");
      const oid = admittedOid(summary.oid);
      if (
        !Array.isArray(summary.parents) ||
        summary.parents.length > 32 ||
        typeof summary.subject !== "string" ||
        summary.subject.length > 4096 ||
        typeof summary.authoredAt !== "number" ||
        !Number.isFinite(summary.authoredAt)
      )
        fail("SOURCE_INVALID");
      const parents = summary.parents.map(admittedOid);
      if (!access.current() || !(await access.authorize()) || !access.current()) fail("DENIED");
      const listed = await owner.listCommitFiles(access, oid, query.maxFilesPerCommit);
      if (
        !listed ||
        !Array.isArray(listed.files) ||
        listed.files.length > query.maxFilesPerCommit ||
        typeof listed.truncated !== "boolean"
      )
        fail("SOURCE_INVALID");
      filesRead += listed.files.length;
      if (filesRead > GIT_HISTORY_SKILL_LIMITS.maxFilesAnalysed) fail("RANGE_TOO_LARGE");
      const files: GitHistoryCommitFile[] = listed.files.map((file) => {
        if (
          !file ||
          typeof file.path !== "string" ||
          typeof file.status !== "string" ||
          !STATUS.has(file.status)
        )
          fail("SOURCE_INVALID");
        return {
          path: file.path,
          status: file.status,
          ...(typeof file.previousPath === "string" ? { previousPath: file.previousPath } : {}),
          ...(typeof file.additions === "number" && Number.isFinite(file.additions)
            ? { additions: file.additions }
            : {}),
          ...(typeof file.deletions === "number" && Number.isFinite(file.deletions)
            ? { deletions: file.deletions }
            : {}),
          ...(typeof file.excerpt === "string" ? { excerpt: file.excerpt } : {}),
        };
      });
      commits.push({
        oid,
        parents,
        subject: summary.subject,
        authoredAt: summary.authoredAt,
        files,
        filesTruncated: listed.truncated,
      });
    }
    return {
      baseOid,
      headOid,
      mergeBaseOid,
      commits,
      commitsTruncated: range.truncated,
      ...(typeof range.sourceGeneration === "string"
        ? { sourceGeneration: range.sourceGeneration }
        : {}),
    };
  };
}
