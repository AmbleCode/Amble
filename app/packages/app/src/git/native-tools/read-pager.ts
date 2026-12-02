import { gitToolsFailure } from "./failure";

export interface GitReadPage {
  nextCursor?: string;
}
export interface GitReadPagerConfig<Page> {
  scopeKey: string;
  authorityKey: string;
  queryKey: string;
  active: boolean;
  connected: boolean;
  supported: boolean;
  authorized: boolean;
  read: (cursor?: string) => Promise<Page>;
}
export interface GitReadPagerState<Page> {
  load: "idle" | "loading" | "loaded" | "offline" | "unsupported" | "denied" | "error";
  page: Page | null;
  pageNumber: number;
  pending: boolean;
  error: string | null;
  canPrevious: boolean;
  canNext: boolean;
}
/** One bounded page of source. Cursors are opaque host output, never decoded or fabricated. */
export function openGitReadPager<Page>(
  nextCursorFor: (page: Page) => string | undefined = () => undefined,
  mergePages?: (current: Page, incoming: Page) => Page,
) {
  let config: GitReadPagerConfig<Page> | null = null;
  let generation = 0;
  let closed = false;
  let cursor: string | undefined;
  const previous: (string | undefined)[] = [];
  const listeners = new Set<() => void>();
  let state: GitReadPagerState<Page> = {
    load: "idle",
    page: null,
    pageNumber: 0,
    pending: false,
    error: null,
    canPrevious: false,
    canNext: false,
  };
  function publish(next: Partial<GitReadPagerState<Page>>) {
    if (closed) return;
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  }
  function retire() {
    generation += 1;
    cursor = undefined;
    previous.length = 0;
    publish({
      page: null,
      pageNumber: 0,
      pending: false,
      error: null,
      canPrevious: false,
      canNext: false,
      load: "idle",
    });
  }
  function readable() {
    return (
      !closed &&
      !!config &&
      config.active &&
      config.connected &&
      config.supported &&
      config.authorized
    );
  }
  function sourceChanged(next: GitReadPagerConfig<Page>) {
    return (
      !config ||
      next.scopeKey !== config.scopeKey ||
      next.authorityKey !== config.authorityKey ||
      next.queryKey !== config.queryKey ||
      next.read !== config.read
    );
  }
  function deliveryCurrent(revision: number) {
    return !closed && revision === generation && readable();
  }
  function acceptPage(
    incoming: Page,
    nextCursor: string | undefined,
    direction: "first" | "next" | "previous" | "window",
  ) {
    const page =
      direction === "next" && state.page && mergePages
        ? mergePages(state.page, incoming)
        : incoming;
    if (direction === "first" || direction === "window") previous.length = 0;
    if (direction === "next") {
      previous.push(cursor);
      if (previous.length > 128) previous.shift();
    }
    if (direction === "previous") previous.pop();
    cursor = nextCursor;
    const pageNumber =
      direction === "first" ? 0 : state.pageNumber + (direction === "previous" ? -1 : 1);
    const nextPageCursor = nextCursorFor(page);
    publish({
      page,
      pageNumber,
      load: "loaded",
      pending: false,
      error: null,
      canPrevious: previous.length > 0,
      canNext: !!nextPageCursor && nextPageCursor !== cursor,
    });
  }
  async function load(
    nextCursor: string | undefined,
    direction: "first" | "next" | "previous" | "window",
  ) {
    if (!readable() || state.pending || !config) return false;
    const origin = config;
    const revision = ++generation;
    publish({ pending: true, load: "loading", error: null });
    try {
      const incoming = await origin.read(nextCursor);
      if (!deliveryCurrent(revision)) return false;
      acceptPage(incoming, nextCursor, direction);
      return true;
    } catch (error) {
      if (closed || revision !== generation) return false;
      const failure = gitToolsFailure(error, true);
      const denied =
        failure.denied ||
        failure.deniedFile ||
        failure.submoduleMetadataDenied ||
        failure.settingsMetadataDenied;
      if (denied) retire();
      publish({
        load: denied ? "denied" : "error",
        pending: false,
        error: failure.message,
      });
      return false;
    }
  }
  return {
    getState: () => state,
    denyPage(expected: Page, reason: string) {
      if (closed || state.page !== expected) return false;
      retire();
      publish({ load: "denied", error: reason });
      return true;
    },
    adopt(page: Page) {
      if (!readable()) return false;
      generation += 1;
      publish({ page, load: "loaded", pending: false, error: null });
      return true;
    },
    subscribe(listener: () => void) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    configure(next: GitReadPagerConfig<Page>) {
      if (closed) return;
      const changed = sourceChanged(next);
      const wasActive = config?.active === true;
      const wasReadable = readable();
      const eligibilityRecovered =
        !!config && (!config.connected || !config.supported || !config.authorized);
      config = next;
      if (changed) retire();
      if (!next.authorized) {
        retire();
        publish({ load: "denied" });
        return;
      }
      if (!next.supported) {
        retire();
        publish({ load: "unsupported" });
        return;
      }
      if (!next.active || !next.connected) {
        generation += 1;
        publish({ pending: false, load: next.connected ? "idle" : "offline" });
        return;
      }
      if (changed || (!wasReadable && (eligibilityRecovered || !state.page)))
        void load(undefined, "first");
      else if (!wasActive) publish({ load: "loaded" });
    },
    refresh: () => load(undefined, "first"),
    next: () =>
      state.load === "loaded" && state.canNext && state.page
        ? load(nextCursorFor(state.page), "next")
        : Promise.resolve(false),
    continueFromNext: () =>
      state.load === "loaded" && state.canNext && state.page
        ? load(nextCursorFor(state.page), "window")
        : Promise.resolve(false),
    previous: () =>
      state.load === "loaded" && state.canPrevious
        ? load(previous[previous.length - 1], "previous")
        : Promise.resolve(false),
    close() {
      closed = true;
      generation += 1;
      state = { ...state, page: null, pending: false, canNext: false, canPrevious: false };
      previous.length = 0;
      listeners.clear();
    },
  };
}
