import {
  GitToolsOperationSchema,
  GitToolsProjectGitPolicySchema,
  type GitToolsProjectGitPolicy,
  type GitToolsOperation,
} from "@getpaseo/protocol/git-tools";
import type { GitToolsGuard } from "./model";
export type ProjectPolicyStatus = "unknown" | "protected" | "unprotected";
interface Context {
  identity: string;
  workspaceId: string;
  projectId: string | null;
  guard: GitToolsGuard | null;
  unavailable: string | null;
}
export interface ProjectPolicyReview {
  page: GitToolsProjectGitPolicy;
  ref: string;
  status: ProjectPolicyStatus;
  identity: string;
  guard: GitToolsGuard;
  expiresAtMs: number;
  operation: Extract<GitToolsOperation, { kind: "projectGitPolicySet" }>;
}
interface Ports {
  context(): Context;
  inspect(): Promise<GitToolsProjectGitPolicy>;
  save(review: ProjectPolicyReview): Promise<boolean>;
  initialDraft?: { ref: string; status: ProjectPolicyStatus };
  saveDraft?(draft: { ref: string; status: ProjectPolicyStatus }): void;
}
const sameGuard = (a: GitToolsGuard | null, b: GitToolsGuard | null) =>
  !!a && !!b && a.head === b.head && a.stateToken === b.stateToken;
const operation = (page: GitToolsProjectGitPolicy, ref: string, status: ProjectPolicyStatus) => ({
  kind: "projectGitPolicySet" as const,
  projectId: page.projectId,
  expectedRevision: page.revision,
  entries: [
    ...page.entries.filter((entry) => entry.ref !== ref),
    ...(status === "unknown" ? [] : [{ ref, status }]),
  ],
  confirm: true as const,
});
const diagnostic = (error: unknown) =>
  error instanceof Error
    ? (error.message.match(/GIT_TOOLS_[A-Z_]+/u)?.[0] ?? "GIT_TOOLS_COMMAND_FAILED")
    : "GIT_TOOLS_COMMAND_FAILED";
function changedContext(origin: Context, current: Context) {
  return (
    current.unavailable ||
    current.identity !== origin.identity ||
    current.projectId !== origin.projectId ||
    current.workspaceId !== origin.workspaceId ||
    !sameGuard(current.guard, origin.guard)
  );
}
function inspectedPolicy(result: unknown, context: Context) {
  const parsed = GitToolsProjectGitPolicySchema.safeParse(result);
  if (
    !parsed.success ||
    parsed.data.projectId !== context.projectId ||
    parsed.data.workspaceId !== context.workspaceId
  )
    return null;
  return parsed.data;
}
export function openProjectPolicyForm(ports: Ports) {
  let closed = false,
    generation = 0;
  let state = {
    ref: ports.initialDraft?.ref ?? "refs/heads/",
    status: ports.initialDraft?.status ?? ("protected" as ProjectPolicyStatus),
    pending: false,
    review: null as ProjectPolicyReview | null,
    diagnostic: null as string | null,
  };
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const check = (review: ProjectPolicyReview) => {
    const current = ports.context();
    if (closed || state.review !== review) return "GIT_TOOLS_STALE_REVIEW";
    if (current.unavailable) return current.unavailable;
    if (Date.now() >= review.expiresAtMs) return "GIT_TOOLS_EXPIRED_REVIEW";
    if (
      current.identity !== review.identity ||
      current.projectId !== review.page.projectId ||
      current.workspaceId !== review.page.workspaceId ||
      !sameGuard(current.guard, review.guard)
    )
      return "GIT_TOOLS_STALE_REVIEW";
    return null;
  };
  const edit = (patch: Partial<typeof state>) => {
    if (closed || state.pending) return;
    generation++;
    emit({ ...patch, review: null, diagnostic: null });
    ports.saveDraft?.({ ref: state.ref, status: state.status });
  };
  return {
    getState: () => state,
    unavailable: () => ports.context().unavailable,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setRef(ref: string) {
      if (state.ref !== ref) edit({ ref });
    },
    setStatus(status: ProjectPolicyStatus) {
      if (state.status !== status) edit({ status });
    },
    check,
    selectReview() {
      const review = state.review,
        problem = review ? check(review) : "GIT_TOOLS_STALE_REVIEW";
      if (problem) {
        emit({ diagnostic: problem });
        return null;
      }
      return review;
    },
    async inspect() {
      if (closed || state.pending) return;
      const origin = ports.context(),
        ref = state.ref,
        status = state.status;
      // Validate even removal: an incomplete edit cannot silently submit another ref.
      if (
        origin.unavailable ||
        !origin.guard ||
        !origin.projectId ||
        !GitToolsOperationSchema.safeParse(
          operation(
            {
              workspaceId: origin.workspaceId,
              projectId: origin.projectId ?? "",
              revision: null,
              entries: [],
              source: "host-owner",
            },
            ref,
            "protected",
          ),
        ).success
      ) {
        emit({ review: null, diagnostic: origin.unavailable ?? "GIT_TOOLS_INVALID_REQUEST" });
        return;
      }
      const ticket = ++generation;
      emit({ pending: true, review: null, diagnostic: null });
      try {
        const result = await ports.inspect(),
          current = ports.context();
        if (closed || ticket !== generation) return;
        if (changedContext(origin, current)) {
          emit({ diagnostic: current.unavailable ?? "GIT_TOOLS_STALE_REVIEW" });
          return;
        }
        const page = inspectedPolicy(result, origin);
        if (!page) {
          emit({ diagnostic: "GIT_TOOLS_INVALID_RESPONSE" });
          return;
        }
        const next = operation(page, ref, status);
        if (!GitToolsOperationSchema.safeParse(next).success) {
          emit({ diagnostic: "GIT_TOOLS_INVALID_REQUEST" });
          return;
        }
        emit({
          review: {
            page,
            ref,
            status,
            identity: origin.identity,
            guard: origin.guard,
            expiresAtMs: Date.now() + 300000,
            operation: next,
          },
        });
      } catch (error) {
        if (!closed && ticket === generation) emit({ diagnostic: diagnostic(error) });
      } finally {
        if (!closed && ticket === generation) emit({ pending: false });
      }
    },
    async save(review: ProjectPolicyReview) {
      const problem = check(review);
      if (state.pending || problem) {
        emit({ diagnostic: problem ?? "GIT_TOOLS_BUSY" });
        return false;
      }
      const ticket = ++generation;
      emit({ pending: true, review: null });
      try {
        const completed = await ports.save(review);
        if (!closed && ticket === generation)
          emit({ diagnostic: "GIT_TOOLS_INSPECT_BEFORE_RETRY" });
        return completed;
      } catch {
        if (!closed && ticket === generation)
          emit({ diagnostic: "GIT_TOOLS_RESULT_UNKNOWN_REFRESH_REQUIRED" });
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
