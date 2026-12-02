import { GitToolsQuerySchema, type GitToolsRemotePublication } from "@getpaseo/protocol/git-tools";
import type { GitToolsGuard } from "./model";

export interface TagPublicationContext {
  identity: string;
  unavailable: string | null;
  guard: GitToolsGuard | null;
}
export interface TagPublicationReview {
  page: GitToolsRemotePublication;
  guard: GitToolsGuard;
  identity: string;
}
interface TagPublicationPorts {
  context(): TagPublicationContext;
  inspect(remote: string, ref: string): Promise<GitToolsRemotePublication>;
  publish(review: TagPublicationReview): Promise<boolean>;
}
const sameGuard = (a: GitToolsGuard | null, b: GitToolsGuard | null) =>
  !!a && !!b && a.head === b.head && a.stateToken === b.stateToken;

function observationProblem(origin: TagPublicationContext, current: TagPublicationContext) {
  if (current.unavailable) return current.unavailable;
  if (current.identity !== origin.identity || !sameGuard(current.guard, origin.guard))
    return "GIT_TOOLS_STALE_REVIEW";
  return null;
}
function pageProblem(page: GitToolsRemotePublication, query: { remote: string; ref: string }) {
  if (
    page.action !== "tagPublish" ||
    page.remote !== query.remote ||
    page.ref !== query.ref ||
    !page.localOid
  )
    return "GIT_TOOLS_INVALID_RESPONSE";
  if (page.remoteOid !== null) return "GIT_TOOLS_REMOTE_REF_EXISTS";
  return null;
}

/** Drafts survive background updates; each mutation consumes its explicit network observation. */
export function openTagPublicationForm(ports: TagPublicationPorts) {
  let closed = false;
  let generation = 0;
  let state = {
    remote: "",
    ref: "refs/tags/",
    pending: false,
    review: null as TagPublicationReview | null,
    diagnostic: null as string | null,
  };
  const listeners = new Set<() => void>();
  const emit = (patch: Partial<typeof state>) => {
    if (closed) return;
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const check = (review: TagPublicationReview): string | null => {
    const current = ports.context();
    if (closed || state.review !== review) return "GIT_TOOLS_STALE_REVIEW";
    if (current.unavailable) return current.unavailable;
    if (current.identity !== review.identity || !sameGuard(current.guard, review.guard))
      return "GIT_TOOLS_STALE_REVIEW";
    if (Date.parse(review.page.expiresAt) <= Date.now()) return "GIT_TOOLS_EXPIRED_REVIEW";
    if (!review.page.localOid || review.page.remoteOid !== null)
      return "GIT_TOOLS_REMOTE_REF_EXISTS";
    return null;
  };
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setField(field: "remote" | "ref", value: string) {
      if (closed || state.pending || state[field] === value) return;
      generation++;
      emit({ [field]: value, review: null, diagnostic: null });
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
    expireReview(review: TagPublicationReview) {
      if (state.review === review && Date.parse(review.page.expiresAt) <= Date.now())
        emit({ review: null, diagnostic: "GIT_TOOLS_EXPIRED_REVIEW" });
    },
    async inspect() {
      if (closed || state.pending) return;
      const origin = ports.context();
      const query = {
        kind: "remotePublicationPreview",
        action: "tagPublish",
        remote: state.remote,
        ref: state.ref,
      };
      if (origin.unavailable || !origin.guard || !GitToolsQuerySchema.safeParse(query).success) {
        emit({ review: null, diagnostic: origin.unavailable ?? "GIT_TOOLS_INVALID_REQUEST" });
        return;
      }
      const ticket = ++generation;
      emit({ pending: true, review: null, diagnostic: null });
      try {
        const page = await ports.inspect(state.remote, state.ref);
        const current = ports.context();
        if (closed || ticket !== generation) return;
        const problem = observationProblem(origin, current) ?? pageProblem(page, query);
        if (problem) {
          emit({ diagnostic: problem });
          return;
        }
        emit({ review: { page, identity: origin.identity, guard: origin.guard } });
      } catch (error) {
        if (!closed && ticket === generation) {
          const message = error instanceof Error ? error.message : "";
          emit({
            diagnostic: message.match(/GIT_TOOLS_[A-Z_]+/u)?.[0] ?? "GIT_TOOLS_COMMAND_FAILED",
          });
        }
      } finally {
        if (!closed && ticket === generation) emit({ pending: false });
      }
    },
    async publish(review: TagPublicationReview) {
      const problem = check(review);
      if (state.pending || problem) {
        emit({ diagnostic: problem ?? "GIT_TOOLS_BUSY" });
        return false;
      }
      const ticket = ++generation;
      // Consume before dispatch. A failure or uncertain effect always needs a fresh inspection.
      emit({ pending: true, review: null });
      try {
        const completed = await ports.publish(review);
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
