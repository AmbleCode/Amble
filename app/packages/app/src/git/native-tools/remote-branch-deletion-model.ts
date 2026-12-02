import {
  GitToolsQuerySchema,
  GitToolsRemoteBranchDeletionSchema,
  GitToolsRemoteBranchCleanupSchema,
  GitToolsRemoteTagDeletionSchema,
  type GitToolsRemoteTagDeletion,
  type GitToolsRemoteBranchCleanup,
  type GitToolsOperation,
  type GitToolsRemoteBranchDeletion,
} from "@getpaseo/protocol/git-tools";
import type { GitToolsGuard } from "./model";

export interface RemoteBranchDeletionContext {
  workspaceId: string;
  projectId: string | null;
  identity: string;
  unavailable: string | null;
  guard: GitToolsGuard | null;
}
type Page = GitToolsRemoteBranchDeletion | GitToolsRemoteBranchCleanup | GitToolsRemoteTagDeletion;
interface Draft {
  remote: string;
  ref: string;
  baseRef?: string;
}
export interface RemoteBranchDeletionReview {
  page: Page & {
    remoteOid: string;
    revision: string;
    status: "unprotected";
  };
  guard: GitToolsGuard;
  identity: string;
}
interface Ports {
  cleanup?: boolean;
  tag?: boolean;
  initialDraft?: Draft;
  saveDraft?(draft: Draft): void;
  context(): RemoteBranchDeletionContext;
  inspect(remote: string, ref: string, baseRef?: string): Promise<Page>;
  remove(review: RemoteBranchDeletionReview): Promise<boolean>;
}
const sameGuard = (a: GitToolsGuard | null, b: GitToolsGuard | null) =>
  !!a && !!b && a.head === b.head && a.stateToken === b.stateToken;
function scopeProblem(origin: RemoteBranchDeletionContext, current: RemoteBranchDeletionContext) {
  if (current.unavailable) return current.unavailable;
  if (current.identity !== origin.identity || !sameGuard(current.guard, origin.guard))
    return "GIT_TOOLS_STALE_REVIEW";
  return null;
}
function readyProblem(page: Page) {
  if (page.purpose === "remote-branch-cleanup" && page.eligibility !== "ready")
    return `GIT_TOOLS_REMOTE_CLEANUP_${page.eligibility.replaceAll("-", "_").toUpperCase()}`;
  if (!page.remoteOid) return "GIT_TOOLS_REMOTE_DELETION_REF_ABSENT";
  if (page.status === "unknown" || !page.revision)
    return "GIT_TOOLS_REMOTE_DELETION_PROTECTION_UNKNOWN";
  if (page.status !== "unprotected") return "GIT_TOOLS_REMOTE_DELETION_PROTECTED";
  if (Date.parse(page.expiresAt) <= Date.now()) return "GIT_TOOLS_EXPIRED_REVIEW";
  return null;
}
function inspectedPage(
  input: Page,
  origin: RemoteBranchDeletionContext,
  remote: string,
  ref: string,
  baseRef: string,
  cleanup: boolean,
  tag: boolean,
) {
  const page = cleanup
    ? GitToolsRemoteBranchCleanupSchema.safeParse(input)
    : (tag ? GitToolsRemoteTagDeletionSchema : GitToolsRemoteBranchDeletionSchema).safeParse(input);
  if (
    !page.success ||
    page.data.workspaceId !== origin.workspaceId ||
    page.data.projectId !== origin.projectId ||
    page.data.remote !== remote ||
    page.data.ref !== ref ||
    (page.data.purpose === "remote-branch-cleanup" && page.data.baseRef !== baseRef)
  )
    throw new Error("GIT_TOOLS_INVALID_RESPONSE");
  return page.data;
}
const diagnosticCode = (error: unknown) =>
  error instanceof Error && /^GIT_TOOLS_[A-Z_]{1,100}$/u.test(error.message)
    ? error.message
    : "GIT_TOOLS_COMMAND_FAILED";

function inspectionQuery(cleanup: boolean, tag: boolean, draft: Draft) {
  let kind = "remoteBranchDeletionPreview";
  if (cleanup) kind = "remoteBranchCleanupPreview";
  else if (tag) kind = "remoteTagDeletionPreview";
  return GitToolsQuerySchema.safeParse({
    kind,
    remote: draft.remote,
    ref: draft.ref,
    ...(cleanup ? { baseRef: draft.baseRef } : {}),
  });
}
/** Inspection grants one exact review; withdrawal/restoration and every dispatch consume its lifetime. */
export function openRemoteBranchDeletionForm(ports: Ports) {
  let closed = false,
    generation = 0;
  let state = {
    remote: ports.initialDraft?.remote ?? "",
    ref: ports.initialDraft?.ref ?? (ports.tag ? "refs/tags/" : "refs/heads/"),
    baseRef: ports.initialDraft?.baseRef ?? "refs/heads/main",
    pending: false,
    observation: null as Page | null,
    review: null as RemoteBranchDeletionReview | null,
    diagnostic: null as string | null,
  };
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const check = (review: RemoteBranchDeletionReview) => {
    const current = ports.context();
    if (closed || state.review !== review) return "GIT_TOOLS_STALE_REVIEW";
    if (current.unavailable) return current.unavailable;
    if (current.identity !== review.identity || !sameGuard(current.guard, review.guard))
      return "GIT_TOOLS_STALE_REVIEW";
    if (
      current.projectId !== review.page.projectId ||
      current.workspaceId !== review.page.workspaceId
    )
      return "GIT_TOOLS_STALE_REVIEW";
    return readyProblem(review.page);
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    unavailable: () => ports.context().unavailable,
    setField(field: "remote" | "ref" | "baseRef", value: string) {
      if (closed || state.pending || state[field] === value) return;
      generation++;
      emit({ [field]: value, observation: null, review: null, diagnostic: null });
      ports.saveDraft?.({
        remote: state.remote,
        ref: state.ref,
        ...(ports.cleanup ? { baseRef: state.baseRef } : {}),
      });
    },
    check,
    selectReview() {
      const review = state.review;
      const problem = review ? check(review) : "GIT_TOOLS_STALE_REVIEW";
      if (problem) {
        emit({ diagnostic: problem });
        return null;
      }
      return review;
    },
    expire(review: RemoteBranchDeletionReview) {
      if (state.review === review && Date.parse(review.page.expiresAt) <= Date.now())
        emit({ review: null, diagnostic: "GIT_TOOLS_EXPIRED_REVIEW" });
    },
    async inspect() {
      if (closed || state.pending) return;
      const origin = ports.context(),
        remote = state.remote,
        ref = state.ref,
        baseRef = state.baseRef;
      if (
        origin.unavailable ||
        !origin.guard ||
        !inspectionQuery(ports.cleanup === true, ports.tag === true, { remote, ref, baseRef })
          .success
      ) {
        emit({
          review: null,
          observation: null,
          diagnostic: origin.unavailable ?? "GIT_TOOLS_INVALID_REQUEST",
        });
        return;
      }
      const ticket = ++generation;
      emit({ pending: true, review: null, observation: null, diagnostic: null });
      try {
        const response = await (ports.cleanup
          ? ports.inspect(remote, ref, baseRef)
          : ports.inspect(remote, ref));
        if (closed || ticket !== generation) return;
        const problem = scopeProblem(origin, ports.context());
        if (problem) {
          emit({ diagnostic: problem });
          return;
        }
        const page = inspectedPage(
          response,
          origin,
          remote,
          ref,
          baseRef,
          ports.cleanup === true,
          ports.tag === true,
        );
        const denied = readyProblem(page);
        if (denied || !page.remoteOid || !page.revision) {
          emit({ observation: page, diagnostic: denied });
          return;
        }
        emit({
          observation: page,
          review: {
            page: {
              ...page,
              remoteOid: page.remoteOid,
              revision: page.revision,
              status: "unprotected",
            },
            guard: origin.guard,
            identity: origin.identity,
          },
        });
      } catch (error) {
        if (!closed && ticket === generation) emit({ diagnostic: diagnosticCode(error) });
      } finally {
        if (!closed && ticket === generation) emit({ pending: false });
      }
    },
    async remove(review: RemoteBranchDeletionReview) {
      const problem = check(review);
      if (state.pending || problem) {
        emit({ diagnostic: problem ?? "GIT_TOOLS_BUSY" });
        return false;
      }
      const ticket = ++generation;
      emit({ pending: true, review: null, observation: null });
      try {
        const completed = await ports.remove(review);
        if (!closed && ticket === generation)
          emit({ diagnostic: "GIT_TOOLS_INSPECT_BEFORE_RETRY" });
        return completed;
      } catch (error) {
        if (!closed && ticket === generation)
          emit({
            diagnostic:
              diagnosticCode(error) === "GIT_TOOLS_COMMAND_FAILED"
                ? "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED"
                : diagnosticCode(error),
          });
        return false;
      } finally {
        if (!closed && ticket === generation) emit({ pending: false });
      }
    },
    close() {
      closed = true;
      generation++;
      listeners.clear();
    },
  };
}

/** Review fields are copied into the existing typed dispatch; no UI draft supplies authority. */
export function reviewedRemoteBranchOperation(
  review: RemoteBranchDeletionReview,
): GitToolsOperation {
  const page = review.page;
  const common = {
    projectId: page.projectId,
    remote: page.remote,
    ref: page.ref,
    destinationIdentity: page.destinationIdentity,
    remoteOid: page.remoteOid,
    policyRevision: page.revision,
    reviewToken: page.reviewToken,
    confirm: true as const,
  };
  if (page.purpose === "remote-branch-cleanup") {
    if (page.eligibility !== "ready" || !page.baseOid) throw new Error("GIT_TOOLS_STALE_REVIEW");
    return {
      ...common,
      kind: "remoteBranchCleanupDelete",
      baseRef: page.baseRef,
      baseOid: page.baseOid,
    };
  }
  return {
    ...common,
    kind:
      page.purpose === "remote-tag-deletion"
        ? "remoteTagDeleteReviewed"
        : "remoteBranchDeleteReviewed",
  };
}
