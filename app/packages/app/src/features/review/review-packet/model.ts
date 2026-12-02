import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { AgentArtifactScreenshot } from "@/features/agent-session/agent-artifacts";
import type { ReviewTestResult } from "./test-evidence";
import type { ProjectReviewClient } from "@/features/review/review-presets";
import type { ReviewCheckReceipt } from "@getpaseo/protocol/project-review";
import type { TestEvidenceClient } from "@/features/verification/project-tests";
import { captureReviewPreviewErrors, type ReviewPreviewErrors } from "./preview-errors-model";

export type ReviewClient = Pick<
  DaemonClient,
  "getCheckoutStatus" | "getCheckoutDiff" | "verifyWorkspaceScripts"
> &
  Partial<
    ProjectReviewClient &
      TestEvidenceClient &
      Pick<DaemonClient, "observeCheckoutDiff" | "nativeReview">
  >;
export interface ReviewScreenshot extends AgentArtifactScreenshot {
  annotation?: string;
}
export interface ReviewScope {
  serverId: string;
  project: string;
  computer: string;
  cwd: string;
  workspaceId: string;
}
export interface ReviewSnapshot {
  schemaVersion: 1;
  project: string;
  computer: string;
  capturedAt: string;
  branch: string | null;
  checks: { name: string; lifecycle: string; code: string; httpStatus?: number }[];
  files: { path: string; additions: number; deletions: number; status: string }[];
  unavailable: string[];
  omittedFiles: number;
  omittedChecks: number;
  limits: string;
  testEvidence?: ReviewTestResult | null;
  previewErrors?: ReviewPreviewErrors;
  verificationChecklist?: readonly ReviewCheckReceipt[];
}
const limits =
  "HTTP preview checks and scoped redacted local console observations are separate evidence. No console observations does not verify app health. Project tests are reported separately. Changed-file summaries exclude source contents. No access invitation is included.";

type ChangedFile = Awaited<ReturnType<ReviewClient["getCheckoutDiff"]>>["files"][number];
type PreviewScript = NonNullable<
  Awaited<ReturnType<ReviewClient["verifyWorkspaceScripts"]>>["scripts"]
>[number];

function inferredFileStatus(file: ChangedFile): string {
  if (file.isNew) return "added";
  return file.isDeleted ? "deleted" : "modified";
}

function summarizePreview(script: PreviewScript): ReviewSnapshot["checks"][number] {
  const check: ReviewSnapshot["checks"][number] = {
    name: script.scriptName,
    lifecycle: script.lifecycle,
    code: script.verification?.code ?? "HOST_CHECK_NOT_REPORTED",
  };
  if (script.verification?.httpStatus) check.httpStatus = script.verification.httpStatus;
  return check;
}
export async function captureReview(
  client: ReviewClient,
  scope: ReviewScope,
): Promise<ReviewSnapshot> {
  const [status, diff, preview] = await Promise.allSettled([
    client.getCheckoutStatus(scope.cwd),
    client.getCheckoutDiff(scope.cwd, { mode: "uncommitted" }),
    client.verifyWorkspaceScripts(scope.workspaceId),
  ]);
  const unavailable: string[] = [];
  const result: ReviewSnapshot = {
    schemaVersion: 1,
    project: scope.project,
    computer: scope.computer,
    capturedAt: new Date().toISOString(),
    branch: null,
    checks: [],
    files: [],
    unavailable,
    omittedFiles: 0,
    omittedChecks: 0,
    limits,
  };
  result.previewErrors = captureReviewPreviewErrors(scope, result.capturedAt);
  if (status.status === "fulfilled" && !status.value.error && status.value.isGit)
    result.branch = status.value.currentBranch;
  else unavailable.push("CHECKOUT_STATUS_UNAVAILABLE");
  if (diff.status === "fulfilled" && !diff.value.error) {
    const valid = diff.value.files.filter(
      (file) =>
        file.path.length <= 1024 &&
        !/^(?:[\\/]|[a-z]:)/i.test(file.path) &&
        !file.path.replace(/\\/g, "/").split("/").includes(".."),
    );
    result.files = valid.slice(0, 250).map((file) => ({
      path: file.path,
      additions: file.additions,
      deletions: file.deletions,
      status: file.status ?? inferredFileStatus(file),
    }));
    result.omittedFiles = diff.value.files.length - result.files.length;
    if (diff.value.diffTooLarge) unavailable.push("DIFF_TRUNCATED");
  } else unavailable.push("CHANGED_FILES_UNAVAILABLE");
  if (preview.status === "fulfilled" && !preview.value.error) {
    result.omittedChecks = Math.max(
      0,
      (preview.value.scripts ?? []).filter((script) => script.type === "service").length - 100,
    );
    result.checks = (preview.value.scripts ?? [])
      .filter((script) => script.type === "service")
      .slice(0, 100)
      .map(summarizePreview);
  } else unavailable.push("PREVIEW_CHECKS_UNAVAILABLE");
  return result;
}

/** Owns result eligibility only; the host continues to authorize each read. */
export function createReviewCapture(client: ReviewClient, scope: ReviewScope) {
  let active = true;
  let generation = 0;
  let pending: Promise<ReviewSnapshot | null> | null = null;
  return {
    activate() {
      active = true;
    },
    capture() {
      if (!active) return Promise.resolve(null);
      if (pending) return pending;
      const current = generation;
      pending = captureReview(client, scope)
        .then((result) => (active && current === generation ? result : null))
        .finally(() => {
          if (current === generation) pending = null;
        });
      return pending;
    },
    dispose() {
      active = false;
      generation++;
      pending = null;
    },
  };
}
