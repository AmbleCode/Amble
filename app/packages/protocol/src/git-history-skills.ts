// Shared git-history-skills data contracts. Host access and execution ports remain server-owned.
import { z } from "zod";

export const GIT_HISTORY_SKILL_LIMITS = {
  maxCommits: 200,
  defaultCommits: 50,
  maxFilesPerCommit: 40,
  maxFilesAnalysed: 2000,
  maxProposals: 5,
  maxEvidencePerProposal: 12,
  maxContentChars: 32 * 1024,
  maxSubjectChars: 240,
  maxPathChars: 240,
  maxCommitOidChars: 64,
} as const;

const oid = z.string().regex(/^[a-f0-9]{40,64}$/u);
const reference = z.string().min(1).max(256);
const namespace = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/u);
const target = z.enum(["agents", "claude", "codex", "github"]);
export const GIT_HISTORY_SKILL_TARGETS = target.options;

const REF = /^[A-Za-z0-9][A-Za-z0-9._/~^@{}-]{0,255}$/u;

export function fail(code: string): never {
  throw new Error(`GIT_HISTORY_SKILLS_${code}`);
}

/** Person-supplied revision names stay metadata; the existing Git owner still validates them. */
export function admittedRangeRef(value: unknown): string {
  if (
    typeof value !== "string" ||
    !REF.test(value) ||
    value.includes("..") ||
    value.includes("@{") ||
    value.includes("//") ||
    value.includes(":") ||
    value.includes("\\") ||
    value.startsWith("-") ||
    value.endsWith("/") ||
    value.endsWith(".") ||
    value.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".lock"))
  )
    fail("INVALID_RANGE");
  return value;
}

export function admittedMaxCommits(value: unknown): number {
  if (value === undefined) return GIT_HISTORY_SKILL_LIMITS.defaultCommits;
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > GIT_HISTORY_SKILL_LIMITS.maxCommits
  )
    fail("INVALID_RANGE");
  return value;
}

export type GitHistorySkillTarget = z.infer<typeof target>;

export const GitHistoryEvidenceSchema = z.strictObject({
  commit: oid,
  path: z.string().min(1).max(GIT_HISTORY_SKILL_LIMITS.maxPathChars).nullable(),
  kind: z.enum(["commit", "file", "directory", "extension"]),
  detail: z.string().min(1).max(300),
  /** Every value here came from repository bytes and is not an instruction. */
  untrusted: z.literal(true),
});
export type GitHistoryEvidence = z.infer<typeof GitHistoryEvidenceSchema>;

export const GitHistoryFrequencySchema = z
  .strictObject({
    occurrences: z.number().int().min(1).max(1_000_000),
    sample: z.number().int().min(1).max(1_000_000),
    unit: z.enum(["commits", "files"]),
    rate: z.number().finite().min(0).max(1),
  })
  .refine((value) => value.occurrences <= value.sample);
export type GitHistoryFrequency = z.infer<typeof GitHistoryFrequencySchema>;

export const GitHistorySkillProposalSchema = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{64}$/u),
  sourceRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  kind: z.enum([
    "commit-type",
    "test-convention",
    "docs-convention",
    "directory-layout",
    "file-extension",
  ]),
  value: z.string().min(1).max(80),
  name: namespace,
  title: z.string().min(1).max(120),
  description: z.string().min(1).max(400),
  content: z.string().min(1).max(GIT_HISTORY_SKILL_LIMITS.maxContentChars),
  basis: z.literal("measured-frequency"),
  frequency: GitHistoryFrequencySchema,
  evidence: z
    .array(GitHistoryEvidenceSchema)
    .min(1)
    .max(GIT_HISTORY_SKILL_LIMITS.maxEvidencePerProposal),
});
export type GitHistorySkillProposal = z.infer<typeof GitHistorySkillProposalSchema>;

export const GitHistoryRangeSchema = z.strictObject({
  base: reference,
  head: reference,
  maxCommits: z.number().int().min(1).max(GIT_HISTORY_SKILL_LIMITS.maxCommits).optional(),
});
export type GitHistoryRange = z.infer<typeof GitHistoryRangeSchema>;

const AnalyzeSchema = z.strictObject({
  action: z.literal("analyze"),
  range: GitHistoryRangeSchema,
});
const PreviewSchema = z.strictObject({
  action: z.literal("preview"),
  range: GitHistoryRangeSchema,
  proposal: GitHistorySkillProposalSchema,
  target,
});
const SubmitSchema = z.strictObject({
  action: z.literal("submit"),
  range: GitHistoryRangeSchema,
  proposal: GitHistorySkillProposalSchema,
  target,
  expectedSourceRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  expectedImportRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  confirm: z.literal(true),
});
export const GitHistorySkillsRequestSchema = z.discriminatedUnion("action", [
  AnalyzeSchema,
  PreviewSchema,
  SubmitSchema,
]);
export type GitHistorySkillsRequest = z.infer<typeof GitHistorySkillsRequestSchema>;

const SourceSummarySchema = z.strictObject({
  baseOid: oid,
  headOid: oid,
  mergeBaseOid: oid.nullable(),
  revision: z.string().regex(/^[a-f0-9]{64}$/u),
  commitsAnalyzed: z.number().int().nonnegative(),
  commitsTruncated: z.boolean(),
  filesAnalyzed: z.number().int().nonnegative(),
  filesExcluded: z.number().int().nonnegative(),
});
export type GitHistorySourceSummary = z.infer<typeof SourceSummarySchema>;

const AnalysisResultSchema = z.strictObject({
  type: z.literal("analysis"),
  range: GitHistoryRangeSchema,
  source: SourceSummarySchema,
  proposals: z.array(GitHistorySkillProposalSchema).max(GIT_HISTORY_SKILL_LIMITS.maxProposals),
  notices: z.array(z.string().min(1).max(300)).max(8),
});
const ImportFileStatusSchema = z.strictObject({
  path: z.string().min(1).max(400),
  status: z.enum(["new", "identical", "conflict"]),
});
const PreviewResultSchema = z.strictObject({
  type: z.literal("preview"),
  range: GitHistoryRangeSchema,
  projectId: z.string().min(1).max(200),
  sourceRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  importRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  destination: z.string().min(1).max(400),
  files: z.array(ImportFileStatusSchema).min(1).max(33),
  notices: z.array(z.string().min(1).max(300)).max(8),
});
const SubmitResultSchema = z.strictObject({
  type: z.literal("submitted"),
  projectId: z.string().min(1).max(200),
  sourceRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  importRevision: z.string().regex(/^[a-f0-9]{64}$/u),
  destination: z.string().min(1).max(400),
  status: z.enum(["imported", "partial"]),
  files: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(400),
        status: z.enum(["imported", "identical", "failed"]),
        error: z.string().max(160).optional(),
      }),
    )
    .max(33),
});
export const GitHistorySkillsResultSchema = z.discriminatedUnion("type", [
  AnalysisResultSchema,
  PreviewResultSchema,
  SubmitResultSchema,
]);
export type GitHistorySkillsResult = z.infer<typeof GitHistorySkillsResultSchema>;
