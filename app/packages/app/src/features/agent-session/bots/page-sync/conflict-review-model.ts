import { SongPageSchema, type SongPage } from "@getpaseo/protocol/song-pages";
import { PageSchema, type Page } from "../model";

export interface BotsPageConflictPorts {
  readPage(page: Page): Promise<SongPage>;
  /** Fresh host revision and unchanged local draft must be checked by the canonical action before replacement. */
  loadReviewed(page: Page, expectedRemoteRevision: number): Promise<void>;
  current(page: Page): boolean;
  exportDraft?(page: Page): void | Promise<void>;
}
export interface BotsPageConflictState {
  local: Page | null;
  remote: SongPage | null;
  preservedDraft: Page | null;
  status: "idle" | "loading" | "ready" | "applying" | "applied" | "error";
  code: string | null;
  reviewId: number;
}
const key = (page: Page | null) =>
  page
    ? JSON.stringify([
        page.id,
        page.spaceId,
        page.revision,
        page.title,
        page.content,
        page.parentId,
        page.sharedBase,
        page.pendingShare,
        page.pendingDelete,
      ])
    : "";
const hostSpace = (page: Page) =>
  (page.pendingShare ?? page.sharedBase ?? page.pendingDelete)?.spaceId;
const diagnostic = (error: unknown) =>
  error instanceof Error && /^(?:DOTS|SONG_PAGES)_[A-Z_]+$/.test(error.message)
    ? error.message
    : "DOTS_PAGE_REVIEW_FAILED";

/** Read/compare/review state only. The injected canonical page action owns every actual mutation. */
export function createBotsPageConflictReview(ports: BotsPageConflictPorts) {
  let state: BotsPageConflictState = {
    local: null,
    remote: null,
    preservedDraft: null,
    status: "idle",
    code: null,
    reviewId: 0,
  };
  let visible = false;
  let latest: Page | null = null;
  let target = "";
  let sequence = 0;
  let applying = false;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<BotsPageConflictState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const refresh = async () => {
    if (!visible || applying || !latest) return;
    const local = PageSchema.parse(latest);
    const request = ++sequence;
    target = key(local);
    const current = () => visible && request === sequence && ports.current(local);
    publish({ local, remote: null, reviewId: request, status: "loading", code: null });
    try {
      if (!current() || !hostSpace(local)) throw new Error("DOTS_HOST_SCOPE_DENIED");
      const parsed = SongPageSchema.safeParse(await ports.readPage(local));
      if (!visible || request !== sequence) return;
      if (!ports.current(local)) throw new Error("DOTS_PAGE_REVIEW_CHANGED");
      if (
        !parsed.success ||
        parsed.data.id !== local.id ||
        parsed.data.spaceId !== hostSpace(local)
      )
        throw new Error("DOTS_HOST_RESPONSE_INVALID");
      publish({ remote: parsed.data, status: "ready" });
    } catch (error) {
      if (visible && request === sequence) publish({ status: "error", code: diagnostic(error) });
    }
  };
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    inspect(page: Page | null, active: boolean) {
      latest = page;
      const changed = key(page) !== target;
      const opened = !visible && active;
      if (!active && visible) {
        sequence++;
        publish({
          status: applying ? "error" : "idle",
          code: applying ? "DOTS_PAGE_REVIEW_UNCERTAIN" : state.code,
        });
      }
      visible = active;
      if (!active || applying) return;
      if (!page) {
        sequence++;
        target = "";
        publish({ local: null, remote: null, status: "idle", code: null });
        return;
      }
      if (changed || opened) void refresh();
    },
    refresh,
    async apply(reviewId: number) {
      const local = state.local;
      const remote = state.remote;
      if (
        !visible ||
        applying ||
        !local ||
        !remote ||
        state.status !== "ready" ||
        state.reviewId !== reviewId ||
        !ports.current(local)
      ) {
        if (visible) publish({ status: "error", code: "DOTS_PAGE_REVIEW_CHANGED" });
        return false;
      }
      const request = ++sequence;
      applying = true;
      publish({ status: "applying", code: null, preservedDraft: state.preservedDraft ?? local });
      try {
        await ports.loadReviewed(local, remote.revision);
        if (!visible || request !== sequence) return false;
        publish({ status: "applied" });
        return true;
      } catch (error) {
        if (visible && request === sequence)
          publish({
            status: "error",
            code: ports.current(local) ? diagnostic(error) : "DOTS_PAGE_REVIEW_UNCERTAIN",
          });
        return false;
      } finally {
        applying = false;
      }
    },
    dispose() {
      visible = false;
      sequence++;
      listeners.clear();
    },
  };
}
