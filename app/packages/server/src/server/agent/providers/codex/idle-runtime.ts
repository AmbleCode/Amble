type Safety = "safe" | "busy" | "unknown";
type Request = (method: string, params?: unknown, timeoutMs?: number) => Promise<unknown>;

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** Tracks all requests on this session's transport, including calls made by helpers.
 * Probe reads bypass the wrapper so they cannot count themselves as activity. */
export function trackCodexRuntimeRequests(client: { request: Request }) {
  const read = client.request.bind(client);
  let pending = 0;
  let generation = 0;
  client.request = async (...args) => {
    pending++;
    generation++;
    try {
      return await read(...args);
    } finally {
      pending--;
      generation++;
    }
  };
  return {
    read,
    activity: () => {
      generation++;
    },
    snapshot: () => ({ pending, generation }),
  };
}

interface Inspection {
  read: Request;
  unchanged: () => boolean;
}

function pageData(response: unknown): { data: unknown[]; nextCursor: unknown } {
  if (!record(response) || !Array.isArray(response.data)) {
    throw new Error("Malformed idle inspection page");
  }
  return { data: response.data, nextCursor: response.nextCursor };
}

function nextPageCursor(
  value: unknown,
  seen: Set<string>,
  allowMissing = false,
): string | undefined {
  if (value === null || (allowMissing && value === undefined)) return undefined;
  if (typeof value !== "string" || !value || seen.has(value)) {
    throw new Error("Invalid idle inspection cursor");
  }
  seen.add(value);
  return value;
}

function requireInspectionPage(inspection: Inspection, page: number): void {
  if (page >= 10 || !inspection.unchanged()) {
    throw new Error("Incomplete idle inspection");
  }
}

function addLoadedThreadIds(loaded: Set<string>, data: unknown[]): void {
  for (const id of data) {
    if (typeof id !== "string" || !id || loaded.has(id)) {
      throw new Error("Invalid loaded thread identity");
    }
    loaded.add(id);
  }
  if (loaded.size > 64) throw new Error("Too many loaded threads to inspect");
}

async function readLoadedThreads(inspection: Inspection): Promise<Set<string>> {
  const loaded = new Set<string>();
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; ; page++) {
    requireInspectionPage(inspection, page);
    const response = pageData(await inspection.read("thread/loaded/list", { cursor, limit: 100 }));
    addLoadedThreadIds(loaded, response.data);
    // Older documented loaded/list responses omit nextCursor entirely.
    cursor = nextPageCursor(response.nextCursor, cursors, true);
    if (cursor === undefined) return loaded;
  }
}

function threadStatusSafety(response: unknown, threadId: string, loaded: boolean): Safety {
  if (!record(response) || !record(response.thread)) return "unknown";
  if (response.thread.id !== threadId || !record(response.thread.status)) return "unknown";
  const status = response.thread.status;
  const flags = status.activeFlags;
  if (status.type === "active") {
    return Array.isArray(flags) && flags.every((flag) => typeof flag === "string")
      ? "busy"
      : "unknown";
  }
  if (status.type !== (loaded ? "idle" : "notLoaded")) return "unknown";
  if (flags !== undefined && (!Array.isArray(flags) || flags.length)) return "unknown";
  return "safe";
}

function goalSafety(response: unknown, threadId: string): Safety {
  if (!record(response) || !("goal" in response)) return "unknown";
  if (response.goal === null) return "safe";
  const goal = response.goal;
  if (!record(goal) || goal.threadId !== threadId) return "unknown";
  if (typeof goal.objective !== "string" || !goal.objective.trim()) return "unknown";
  if (goal.status === "active") return "busy";
  return ["paused", "complete"].includes(String(goal.status)) ? "safe" : "unknown";
}

function isBackgroundTerminal(entry: unknown): boolean {
  if (!record(entry)) return false;
  return (
    typeof entry.processId === "string" &&
    Boolean(entry.processId) &&
    typeof entry.itemId === "string" &&
    Boolean(entry.itemId) &&
    typeof entry.command === "string" &&
    typeof entry.cwd === "string"
  );
}

async function backgroundTerminalSafety(inspection: Inspection, threadId: string): Promise<Safety> {
  const cursors = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; ; page++) {
    requireInspectionPage(inspection, page);
    const response = pageData(
      await inspection.read("thread/backgroundTerminals/list", {
        threadId,
        cursor,
        limit: 100,
      }),
    );
    if (response.data.length) return response.data.every(isBackgroundTerminal) ? "busy" : "unknown";
    cursor = nextPageCursor(response.nextCursor, cursors);
    if (cursor === undefined) return "safe";
  }
}

async function inspectThread(
  inspection: Inspection,
  threadId: string,
  loaded: boolean,
): Promise<Safety> {
  if (!inspection.unchanged()) return "unknown";
  const response = await inspection.read("thread/read", { threadId, includeTurns: false });
  const status = threadStatusSafety(response, threadId, loaded);
  if (status !== "safe") return status;
  const goal = goalSafety(await inspection.read("thread/goal/get", { threadId }), threadId);
  if (goal !== "safe") return goal;
  return loaded ? backgroundTerminalSafety(inspection, threadId) : "safe";
}

/** Read-only, bounded proof for every thread owned by this app-server process.
 * Unsupported APIs and incomplete enumeration are deliberately not an idle proof. */
export async function inspectCodexIdleRuntime(options: {
  read: Request;
  threadId: string;
  knownChildThreadIds: string[];
  unchanged: () => boolean;
}): Promise<Safety> {
  const deadline = Date.now() + 10_000;
  const inspection: Inspection = {
    unchanged: options.unchanged,
    read: (method, params) => {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error("Idle inspection deadline exceeded");
      return options.read(method, params, Math.min(2_000, remaining));
    },
  };
  try {
    if (!options.threadId || options.knownChildThreadIds.some((id) => !id)) return "unknown";
    const loaded = await readLoadedThreads(inspection);
    if (!loaded.has(options.threadId)) return "unknown";
    const ids = new Set([...loaded, ...options.knownChildThreadIds]);
    if (ids.size > 64) return "unknown";
    for (const threadId of ids) {
      const safety = await inspectThread(inspection, threadId, loaded.has(threadId));
      if (safety !== "safe") return safety;
    }
    return Date.now() <= deadline && options.unchanged() ? "safe" : "unknown";
  } catch {
    return "unknown";
  }
}
