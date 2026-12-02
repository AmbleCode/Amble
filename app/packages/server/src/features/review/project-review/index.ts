import { randomUUID } from "node:crypto";
import {
  ProjectReviewInputSchema,
  ProjectReviewResultSchema,
  type ProjectReviewResult,
  type ProjectReviewInput,
  type ReviewCheckReceipt,
} from "@getpaseo/protocol/project-review";
import {
  ProjectReviewError,
  type ProjectReviewAccess,
  type ProjectReviewService,
} from "./contracts.js";
import { authorize, assertCurrent, contentIdentity, loadPolicy, savePolicy } from "./source.js";
import { buildPreview } from "./preview.js";
export type { ProjectReviewSourceAccess } from "./source.js";
/** Read the existing review owner's bounded current content and policy identities. */
export async function readProjectReviewSource(
  access: import("./source.js").ProjectReviewSourceAccess,
  signal?: AbortSignal,
): Promise<{ revision: string | null; policyRevision: string | null }> {
  const content = await contentIdentity(access, signal);
  const policy = await loadPolicy(access, "worktree", signal).catch(() => null);
  await authorize(access, signal);
  return {
    revision: content ? `${content.revision}:${content.content}` : null,
    policyRevision: policy ? (policy.policy.revision ?? "absent") : null,
  };
}
export {
  ProjectReviewError,
  type ProjectReviewAccess,
  type ProjectReviewService,
  type ProjectReviewExecution,
  type ProjectReviewScript,
} from "./contracts.js";
const key = (access: ProjectReviewAccess) =>
  `${access.projectId}\0${access.workspaceId}\0${access.root}`;
const same = (a: ReviewCheckReceipt["before"], b: ReviewCheckReceipt["before"]) =>
  !!a && !!b && a.revision === b.revision && a.content === b.content;
function executionStatus(exitCode: number | null, kind: string): ReviewCheckReceipt["status"] {
  if (exitCode === null) return "unknown";
  if (exitCode !== 0) return "failed";
  return ["test", "browser"].includes(kind) ? "completed" : "passed";
}
function receiptFreshness(
  definitionCurrent: boolean,
  value: ReviewCheckReceipt,
  current: ReviewCheckReceipt["before"],
): ReviewCheckReceipt["freshness"] {
  if (!definitionCurrent) return "stale";
  if (!value.before || !value.after || !current) return "unknown";
  return same(value.before, value.after) && same(value.after, current) ? "current" : "stale";
}
export function createProjectReviewService(): ProjectReviewService {
  const receipts = new Map<
    string,
    { scope: string; definitionRevision: string; value: ReviewCheckReceipt }
  >();
  const starts = new Set<string>();
  const lifetime = new AbortController();
  let disposed = false;
  async function readReceipt(access: ProjectReviewAccess, runId: string, signal?: AbortSignal) {
    const stored = receipts.get(runId);
    if (!stored || stored.scope !== key(access))
      throw new ProjectReviewError("PROJECT_REVIEW_RECEIPT_UNAVAILABLE");
    const execution = await access.execution(stored.value.scriptName, stored.value.executionId);
    await authorize(access, signal);
    const current = await contentIdentity(access, signal);
    const definitionCurrent = (await access.scripts()).some(
      (entry) =>
        entry.name === stored.value.scriptName && entry.revision === stored.definitionRevision,
    );
    await authorize(access, signal);
    const value = { ...stored.value, checkedAt: new Date().toISOString() };
    if (!execution) {
      value.status = "unknown";
      value.freshness = "unknown";
      return value;
    }
    if (execution.lifecycle === "stopped") {
      if (!value.after) value.after = current;
      value.finishedAt = execution.endedAt;
      value.exitCode = execution.exitCode;
      value.status = executionStatus(execution.exitCode, value.kind);
    }
    value.freshness = receiptFreshness(definitionCurrent, value, current);
    stored.value = value;
    return value;
  }
  async function startCheck(
    access: ProjectReviewAccess,
    input: Extract<ProjectReviewInput, { action: "checkStart" }>,
    signal: AbortSignal,
  ) {
    const scope = key(access);
    if (starts.has(scope)) throw new ProjectReviewError("PROJECT_REVIEW_BUSY");
    starts.add(scope);
    try {
      const preview = await buildPreview(
        access,
        input.source,
        input.presetId,
        input.expectedRevision,
        signal,
      );
      if (preview.digest !== input.previewDigest)
        throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
      const check = preview.checks.find((entry) => entry.kind === input.kind);
      if (!check || check.availability !== "ready" || !check.definitionRevision)
        throw new ProjectReviewError("PROJECT_REVIEW_CHECK_UNAVAILABLE");
      const scripts = await access.scripts();
      const script = scripts.find((entry) => entry.name === check.scriptName);
      if (!script || script.running || script.revision !== check.definitionRevision)
        throw new ProjectReviewError("PROJECT_REVIEW_CHECK_CHANGED");
      const before = await contentIdentity(access, signal);
      await authorize(access, signal, true);
      const execution = await access.startScript(check.scriptName, check.definitionRevision, () =>
        assertCurrent(access, signal, true),
      );
      await authorize(access, signal);
      const finished = execution.lifecycle === "stopped";
      const value: ReviewCheckReceipt = {
        runId: randomUUID(),
        presetId: preview.presetId,
        presetVersion: preview.presetVersion,
        policy: preview.policy,
        kind: check.kind,
        scriptName: check.scriptName,
        executionId: execution.executionId,
        terminalId: execution.terminalId,
        status: finished ? executionStatus(execution.exitCode, check.kind) : "running",
        startedAt: execution.startedAt,
        finishedAt: finished ? execution.endedAt : null,
        exitCode: finished ? execution.exitCode : null,
        before,
        after: null,
        freshness: "unknown",
        checkedAt: new Date().toISOString(),
      };
      receipts.set(value.runId, {
        scope,
        definitionRevision: check.definitionRevision,
        value,
      });
      if (receipts.size > 200) receipts.delete(receipts.keys().next().value!);
      return { receipt: value };
    } finally {
      starts.delete(scope);
    }
  }
  return {
    async execute(rawAccess, rawInput, requestSignal) {
      const signal = AbortSignal.any([lifetime.signal, ...(requestSignal ? [requestSignal] : [])]);
      if (disposed) throw new ProjectReviewError("PROJECT_REVIEW_UNAVAILABLE");
      const access = await authorize(rawAccess, signal);
      const parsed = ProjectReviewInputSchema.safeParse(rawInput);
      if (!parsed.success) throw new ProjectReviewError("PROJECT_REVIEW_INVALID_INPUT");
      const input = parsed.data;
      let result: ProjectReviewResult;
      try {
        if (input.action === "load") result = await loadPolicy(access, input.source, signal);
        else if (input.action === "save")
          result = await savePolicy(access, input.document, input.expectedRevision, signal);
        else if (input.action === "preview")
          result = {
            preview: await buildPreview(
              access,
              input.source,
              input.presetId,
              input.expectedRevision,
              signal,
            ),
          };
        else if (input.action === "checkRead")
          result = { receipt: await readReceipt(access, input.runId, signal) };
        else result = await startCheck(access, input, signal);
        await authorize(access, signal);
        return ProjectReviewResultSchema.parse(result);
      } catch (error) {
        if (error instanceof ProjectReviewError) throw error;
        if (
          error instanceof Error &&
          [
            "PROJECT_REVIEW_DENIED",
            "PROJECT_REVIEW_BUSY",
            "PROJECT_REVIEW_CHECK_CHANGED",
            "PROJECT_REVIEW_CHECK_UNAVAILABLE",
          ].includes(error.message)
        )
          throw new ProjectReviewError(error.message);
        throw new ProjectReviewError("PROJECT_REVIEW_UNAVAILABLE");
      }
    },
    async assertResponseCurrent(access, result, requestSignal) {
      const signal = AbortSignal.any([lifetime.signal, ...(requestSignal ? [requestSignal] : [])]);
      await authorize(access, signal);
      const policy = result.preview?.policy ?? result.policy ?? result.receipt?.policy;
      if (policy) {
        const current = await loadPolicy(access, policy.kind, signal);
        if (current.policy.revision !== policy.revision || current.policy.commit !== policy.commit)
          throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
      }
      if (result.preview) {
        const current = await buildPreview(
          access,
          result.preview.policy.kind,
          result.preview.presetId,
          result.preview.policy.revision!,
          signal,
        );
        if (current.digest !== result.preview.digest)
          throw new ProjectReviewError("PROJECT_REVIEW_SOURCE_CHANGED");
      }
      await authorize(access, signal);
    },
    dispose() {
      disposed = true;
      lifetime.abort();
      receipts.clear();
      starts.clear();
    },
  };
}
