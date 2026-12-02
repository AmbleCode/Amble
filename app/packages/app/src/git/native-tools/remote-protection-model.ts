import {
  GitToolsQuerySchema,
  GitToolsRemoteProtectionSchema,
  GitToolsRemoteTagProtectionSchema,
  type GitToolsRemoteTagProtection,
  type GitToolsRemoteProtection,
} from "@getpaseo/protocol/git-tools";
import type { GitToolsGuard } from "./model";

export type RemoteProtectionStatus = "protected" | "unprotected";
interface Context {
  identity: string;
  projectId: string | null;
  guard: GitToolsGuard | null;
  unavailable: string | null;
}
export interface RemoteProtectionReview {
  page: GitToolsRemoteProtection | GitToolsRemoteTagProtection;
  status: RemoteProtectionStatus;
  identity: string;
  guard: GitToolsGuard;
}
interface Ports {
  tag?: boolean;
  initialDraft?: { remote: string; ref: string; status: RemoteProtectionStatus };
  saveDraft?(draft: { remote: string; ref: string; status: RemoteProtectionStatus }): void;
  context(): Context;
  inspect(
    remote: string,
    ref: string,
  ): Promise<GitToolsRemoteProtection | GitToolsRemoteTagProtection>;
  save(review: RemoteProtectionReview): Promise<boolean>;
}
const sameGuard = (a: GitToolsGuard | null, b: GitToolsGuard | null) =>
  !!a && !!b && a.head === b.head && a.stateToken === b.stateToken;
function inspectionProblem(origin: Context, current: Context) {
  if (current.unavailable) return current.unavailable;
  if (
    current.identity !== origin.identity ||
    current.projectId !== origin.projectId ||
    !sameGuard(current.guard, origin.guard)
  )
    return "GIT_TOOLS_STALE_REVIEW";
  return null;
}
function inspectedPage(
  result: unknown,
  remote: string,
  ref: string,
  projectId: string,
  tag: boolean,
) {
  const page = (tag ? GitToolsRemoteTagProtectionSchema : GitToolsRemoteProtectionSchema).safeParse(
    result,
  );
  if (
    !page.success ||
    page.data.remote !== remote ||
    page.data.ref !== ref ||
    page.data.projectId !== projectId ||
    Date.parse(page.data.expiresAt) <= Date.now()
  )
    return null;
  return page.data;
}
function diagnosticCode(error: unknown) {
  return error instanceof Error
    ? (error.message.match(/GIT_TOOLS_[A-Z_]+/u)?.[0] ?? "GIT_TOOLS_COMMAND_FAILED")
    : "GIT_TOOLS_COMMAND_FAILED";
}

export function openRemoteProtectionForm(ports: Ports) {
  let closed = false,
    generation = 0;
  let state = {
    remote: ports.initialDraft?.remote ?? "",
    ref: ports.initialDraft?.ref ?? (ports.tag ? "refs/tags/" : "refs/heads/"),
    status: ports.initialDraft?.status ?? ("protected" as RemoteProtectionStatus),
    pending: false,
    review: null as RemoteProtectionReview | null,
    diagnostic: null as string | null,
  };
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const check = (review: RemoteProtectionReview) => {
    const current = ports.context();
    if (closed || state.review !== review) return "GIT_TOOLS_STALE_REVIEW";
    if (current.unavailable) return current.unavailable;
    if (
      current.identity !== review.identity ||
      current.projectId !== review.page.projectId ||
      !sameGuard(current.guard, review.guard)
    )
      return "GIT_TOOLS_STALE_REVIEW";
    if (Date.parse(review.page.expiresAt) <= Date.now()) return "GIT_TOOLS_EXPIRED_REVIEW";
    return null;
  };
  const edit = (patch: Partial<typeof state>) => {
    if (closed || state.pending) return;
    generation++;
    emit({ ...patch, review: null, diagnostic: null });
    ports.saveDraft?.({ remote: state.remote, ref: state.ref, status: state.status });
  };
  return {
    getState: () => state,
    unavailable: () => ports.context().unavailable,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setField(field: "remote" | "ref", value: string) {
      if (state[field] !== value) edit({ [field]: value });
    },
    setStatus(status: RemoteProtectionStatus) {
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
    expire(review: RemoteProtectionReview) {
      if (state.review === review && Date.parse(review.page.expiresAt) <= Date.now())
        emit({ review: null, diagnostic: "GIT_TOOLS_EXPIRED_REVIEW" });
    },
    async inspect() {
      if (closed || state.pending) return;
      const origin = ports.context();
      const query = {
        kind: ports.tag ? "remoteTagProtectionPreview" : "remoteProtectionPreview",
        remote: state.remote,
        ref: state.ref,
      };
      if (
        origin.unavailable ||
        !origin.guard ||
        !origin.projectId ||
        !GitToolsQuerySchema.safeParse(query).success
      ) {
        emit({ review: null, diagnostic: origin.unavailable ?? "GIT_TOOLS_INVALID_REQUEST" });
        return;
      }
      const ticket = ++generation,
        status = state.status;
      emit({ pending: true, review: null, diagnostic: null });
      try {
        const result = await ports.inspect(query.remote, query.ref),
          current = ports.context();
        if (closed || ticket !== generation) return;
        const problem = inspectionProblem(origin, current);
        if (problem) {
          emit({ diagnostic: problem });
          return;
        }
        const page = inspectedPage(
          result,
          query.remote,
          query.ref,
          origin.projectId,
          ports.tag === true,
        );
        if (!page) {
          emit({ diagnostic: "GIT_TOOLS_INVALID_RESPONSE" });
          return;
        }
        emit({
          review: { page, status, identity: origin.identity, guard: origin.guard },
        });
      } catch (error) {
        if (!closed && ticket === generation)
          emit({
            diagnostic: diagnosticCode(error),
          });
      } finally {
        if (!closed && ticket === generation) emit({ pending: false });
      }
    },
    async save(review: RemoteProtectionReview) {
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
