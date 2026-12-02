import type {
  CloudComputer,
  CloudWorkspaceConnection,
  CloudWorkspaceList,
} from "@getpaseo/protocol/cloud-workspaces";
import type { CloudClientCode } from "@/features/cloud/cloud-workspaces";
import { defaultCloudCreate } from "@/features/cloud/cloud-workspaces";
import type {
  CloudFailoverCode,
  CloudFailoverDeps,
  CloudFailoverOutcome,
  RunCloudFailover,
} from "./contract";

const DEFAULT_POLL_INTERVAL_MS = 3_000;
const DEFAULT_TIMEOUT_MS = 10 * 60 * 1_000;

function nowFrom(deps: CloudFailoverDeps): number {
  return deps.now?.() ?? Date.now();
}

function isAbort(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (typeof error === "object" &&
      error !== null &&
      (error as { name?: unknown }).name === "AbortError")
  );
}

function clientCode(error: unknown): CloudClientCode | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" ? (code as CloudClientCode) : null;
}

function unavailable(
  code: CloudFailoverCode,
  computer?: Pick<CloudComputer, "id" | "name">,
): CloudFailoverOutcome {
  return {
    kind: "unavailable",
    code,
    ...(computer ? { computerId: computer.id, name: computer.name } : {}),
  };
}

function mapError(
  error: unknown,
  phase: "list" | "create" | "start" | "connect",
): CloudFailoverCode {
  const code = clientCode(error);
  switch (code) {
    case "CLOUD_AUTH_REQUIRED":
    case "CLOUD_SESSION_CHANGED":
      return "CLOUD_FALLBACK_AUTH_REQUIRED";
    case "CLOUD_SUBSCRIPTION_REQUIRED":
      return "CLOUD_FALLBACK_SUBSCRIPTION_REQUIRED";
    case "CLOUD_ACCESS_DENIED":
    case "CLOUD_QUOTA_EXCEEDED":
      return "CLOUD_FALLBACK_DENIED";
    case "CLOUD_CONFLICT":
    case "CLOUD_RESULT_UNKNOWN":
      if (phase === "start") return "CLOUD_FALLBACK_START_FAILED";
      // A lost create reply is recovered by the next attempt's list, never replayed.
      return "CLOUD_FALLBACK_NOT_READY";
    default:
      return "CLOUD_FALLBACK_UNAVAILABLE";
  }
}

/**
 * Pick the computer the existing Cloud panel calls the primary one: a running
 * computer first, then one already provisioning, then a stopped one. A failed
 * or unknown computer remains selectable so the caller can report it instead
 * of silently choosing a different account computer.
 */
function primaryComputer(computers: readonly CloudComputer[]): CloudComputer | null {
  const active = computers.filter(
    (computer) => computer.status !== "deleted" && computer.status !== "deleting",
  );
  return (
    active.find((computer) => computer.status === "running") ??
    active.find((computer) => computer.status === "creating" || computer.status === "starting") ??
    active.find((computer) => computer.status === "stopped") ??
    active[0] ??
    null
  );
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      return;
    }
    const timer = setTimeout(done, ms);
    function done() {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }
    function onAbort() {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

type WaitResult = { computer: CloudComputer } | { outcome: CloudFailoverOutcome };

async function waitForRunning(
  deps: CloudFailoverDeps,
  initial: CloudComputer,
  list: () => Promise<CloudWorkspaceList>,
  pollIntervalMs: number,
  deadline: number,
  sleep: (ms: number, signal: AbortSignal) => Promise<void>,
): Promise<WaitResult> {
  let computer = initial;
  let startRequested = false;
  // Creation may briefly report stopped before the one-switch start. An
  // explicit stop is different: never start a computer that was stopping.
  const mayStart = computer.status === "stopped" || computer.status === "creating";
  let requestPhase: "list" | "start" = "list";
  try {
    while (!(computer.status === "running" && computer.connectionReady)) {
      if (deps.signal.aborted) return { outcome: { kind: "cancelled" } };
      if (computer.status === "deleted" || computer.status === "stopping") {
        return { outcome: unavailable("CLOUD_FALLBACK_NOT_READY", computer) };
      }
      if (computer.status === "failed") {
        return { outcome: unavailable("CLOUD_FALLBACK_START_FAILED", computer) };
      }
      if (computer.status === "unknown") {
        return { outcome: unavailable("CLOUD_FALLBACK_NOT_READY", computer) };
      }
      if (computer.status === "stopped") {
        if (!mayStart) return { outcome: unavailable("CLOUD_FALLBACK_NOT_READY", computer) };
        if (startRequested) {
          return { outcome: unavailable("CLOUD_FALLBACK_START_FAILED", computer) };
        }
        startRequested = true;
        requestPhase = "start";
        deps.onProgress?.({
          phase: "starting",
          computerId: computer.id,
          name: computer.name,
        });
        await deps.client.request(
          {
            action: "start",
            id: computer.id,
            requestId: deps.requestId(),
            input: { expectedRevision: computer.revision },
          },
          deps.signal,
        );
      } else {
        if (nowFrom(deps) >= deadline) {
          return { outcome: unavailable("CLOUD_FALLBACK_TIMEOUT", computer) };
        }
        deps.onProgress?.({
          phase: "waiting",
          computerId: computer.id,
          name: computer.name,
        });
        await sleep(pollIntervalMs, deps.signal);
      }
      if (deps.signal.aborted) return { outcome: { kind: "cancelled" } };
      requestPhase = "list";
      const next = (await list()).computers.find((item) => item.id === computer.id);
      if (!next) return { outcome: unavailable("CLOUD_FALLBACK_NOT_READY", computer) };
      computer = next;
    }
    return { computer };
  } catch (error) {
    if (deps.signal.aborted || isAbort(error)) return { outcome: { kind: "cancelled" } };
    return { outcome: unavailable(mapError(error, requestPhase)) };
  }
}

type CreateResult = { computer: CloudComputer } | { outcome: CloudFailoverOutcome };

/**
 * Create the one reviewed default computer for an account that has none. The
 * account must already have set a monthly spending limit, so this never grants
 * spend authority; the control service still checks entitlement, the allowance
 * and the computer limit. Anything missing returns the existing no-computer
 * outcome so the person is sent to the Cloud panel instead.
 */
async function createFirstComputer(
  deps: CloudFailoverDeps,
  budgetCents: number | null,
): Promise<CreateResult> {
  if (budgetCents === null) return { outcome: unavailable("CLOUD_FALLBACK_NO_COMPUTER") };
  const catalog = await deps.client.request({ action: "catalog" }, deps.signal);
  if (!catalog.available || catalog.maxComputers < 1 || catalog.storageMonthlyCentsPerGiB === null)
    return { outcome: unavailable("CLOUD_FALLBACK_NO_COMPUTER") };
  const candidate = defaultCloudCreate(catalog);
  if (!candidate) return { outcome: unavailable("CLOUD_FALLBACK_NO_COMPUTER") };
  deps.onProgress?.({ phase: "creating" });
  const created = await deps.client.request(
    { action: "create", input: candidate.input, requestId: deps.requestId() },
    deps.signal,
  );
  return { computer: created.computer };
}

type ConnectionResult = { reply: CloudWorkspaceConnection } | { outcome: CloudFailoverOutcome };

async function requestConnection(
  deps: CloudFailoverDeps,
  computer: CloudComputer,
  list: () => Promise<CloudWorkspaceList>,
): Promise<ConnectionResult> {
  const connect = (target: CloudComputer) =>
    deps.client.request(
      {
        action: "connection",
        id: target.id,
        requestId: deps.requestId(),
        input: { expectedRevision: target.revision },
      },
      deps.signal,
    );
  try {
    return { reply: await connect(computer) };
  } catch (error) {
    // A task may have changed the revision while the computer was starting.
    // A conflict is a definitive rejection, so one fresh-revision read is safe.
    if (clientCode(error) !== "CLOUD_CONFLICT") throw error;
    const next = (await list()).computers.find((item) => item.id === computer.id);
    if (!next) return { outcome: unavailable("CLOUD_FALLBACK_NOT_READY", computer) };
    return { reply: await connect(next) };
  }
}

/**
 * Start or reuse one cloud computer and return its existing account-bound host
 * offer. This is intentionally a read/start/connect sequence only: it never
 * stops, deletes, force-stops or changes a budget, and never accepts an owner
 * invitation silently.
 */
export const runCloudFailover: RunCloudFailover = async (deps) => {
  const pollIntervalMs = deps.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const sleep = deps.sleep ?? defaultSleep;
  const deadline = nowFrom(deps) + timeoutMs;
  const list = (): Promise<CloudWorkspaceList> =>
    deps.client.request({ action: "list" }, deps.signal);
  let phase: "list" | "create" | "connect" = "list";

  try {
    deps.onProgress?.({ phase: "listing" });
    const listed = await list();
    if (listed.usage.fallbackEnabled === false) {
      return unavailable("CLOUD_FALLBACK_DISABLED");
    }
    let computer = primaryComputer(listed.computers);
    if (!computer) {
      if (!deps.createIfMissing) return unavailable("CLOUD_FALLBACK_NO_COMPUTER");
      phase = "create";
      const created = await createFirstComputer(deps, listed.usage.budgetCents);
      if ("outcome" in created) return created.outcome;
      computer = created.computer;
      phase = "list";
    }

    const ready = await waitForRunning(deps, computer, list, pollIntervalMs, deadline, sleep);
    if ("outcome" in ready) return ready.outcome;
    if (deps.signal.aborted) return { kind: "cancelled" };

    const selected = ready.computer;
    phase = "connect";
    deps.onProgress?.({
      phase: "connecting",
      computerId: selected.id,
      name: selected.name,
    });
    const connection = await requestConnection(deps, selected, list);
    if ("outcome" in connection) return connection.outcome;
    const reply = connection.reply;
    if ("invitation" in reply) {
      return {
        kind: "pairing-required",
        computerId: selected.id,
        name: selected.name,
        invitation: reply.invitation,
      };
    }
    if (!("offer" in reply)) {
      return unavailable("CLOUD_FALLBACK_NOT_READY", selected);
    }
    const serverId = await deps.pairOffer(reply.offer);
    if (!serverId) return unavailable("CLOUD_FALLBACK_DENIED", selected);
    deps.onProgress?.({
      phase: "paired",
      computerId: selected.id,
      name: selected.name,
      serverId,
    });
    return {
      kind: "ready",
      computerId: selected.id,
      name: selected.name,
      serverId,
      offer: reply.offer,
    };
  } catch (error) {
    if (deps.signal.aborted || isAbort(error)) return { kind: "cancelled" };
    return unavailable(mapError(error, phase));
  }
};
