import type { PluginPeopleAccount, PluginPeopleUnavailableReason } from "@lyre/plugin/client";
import {
  peopleFailure,
  type PeopleCommand,
  type PeopleResponse,
} from "@getpaseo/protocol/account-teams";

export interface PeopleIdentity {
  userId: string;
  generation: number;
  /** Set when the account's Team owns the member list. */
  membership?: "team";
}

/** Thrown by `read` when it knows why the account cannot be used. */
export class PeopleUnavailable extends Error {
  constructor(readonly reason: PluginPeopleUnavailableReason) {
    super("TEAMS_PEOPLE_UNAVAILABLE");
  }
}

/** One mounted surface owns its timer, requests and public account snapshot. */
export function createPeopleSession(deps: {
  read(): Promise<PeopleIdentity | null>;
  current(identity: PeopleIdentity): boolean;
  subscribe(listener: () => void): () => void;
  exchange(
    identity: PeopleIdentity,
    command: PeopleCommand,
    signal: AbortSignal,
  ): Promise<PeopleResponse>;
  createId(): string;
  lifetime: AbortSignal;
}) {
  let identity: PeopleIdentity | null = null;
  let requests = new AbortController();
  let ticket = 0;
  let running = false;
  let pending = false;
  let readCancellation: AbortController | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let snapshotSignal = requests.signal;
  const listeners = new Set<() => void>();
  let snapshot = makeSnapshot("loading");

  function makeSnapshot(
    phase: PluginPeopleAccount["phase"],
    reason?: PluginPeopleUnavailableReason,
  ): PluginPeopleAccount {
    const captured = identity;
    const signal = requests.signal;
    return {
      active: running && !deps.lifetime.aborted,
      phase,
      reason,
      userId: captured?.userId ?? null,
      ...(captured?.membership ? { membership: captured.membership } : {}),
      scope: captured ? `${captured.userId}:${captured.generation}` : null,
      createId: deps.createId,
      async exchange(command) {
        if (
          !captured ||
          phase !== "ready" ||
          signal.aborted ||
          deps.lifetime.aborted ||
          !deps.current(captured)
        )
          throw new Error("ACCOUNT_AUTH_REQUIRED");
        try {
          const result = await deps.exchange(captured, command, signal);
          if (signal.aborted || deps.lifetime.aborted || !deps.current(captured))
            throw new Error("ACCOUNT_AUTH_REQUIRED");
          return result;
        } catch (error) {
          if (signal.aborted || deps.lifetime.aborted || !deps.current(captured)) {
            // eslint-disable-next-line preserve-caught-error -- Public retirement errors must not retain private transport causes.
            throw new Error("ACCOUNT_AUTH_REQUIRED");
          }
          throw peopleFailure(error);
        }
      },
    };
  }

  function publish(phase: PluginPeopleAccount["phase"], reason?: PluginPeopleUnavailableReason) {
    const scope = identity ? `${identity.userId}:${identity.generation}` : null;
    if (
      snapshot.phase === phase &&
      snapshot.reason === reason &&
      snapshot.scope === scope &&
      snapshot.active === running &&
      snapshotSignal === requests.signal
    )
      return;
    snapshotSignal = requests.signal;
    snapshot = makeSnapshot(phase, reason);
    // Snapshot before delivery: callbacks can unsubscribe or subscribe reentrantly.
    const pendingListeners = Array.from(listeners);
    for (const listener of pendingListeners) listener();
  }

  function replaceIdentity(next: PeopleIdentity | null) {
    if (next?.userId !== identity?.userId || next?.generation !== identity?.generation) {
      requests.abort();
      requests = new AbortController();
      identity = next;
    }
  }

  function retire() {
    ticket += 1;
    readCancellation?.abort();
    requests.abort();
    requests = new AbortController();
    identity = null;
    publish(deps.lifetime.aborted ? "unavailable" : "loading");
    // Account owners may notify in the middle of committing their new session.
    queueMicrotask(() => void refresh());
  }

  async function refresh() {
    if (!running || pending || deps.lifetime.aborted) return;
    pending = true;
    const currentTicket = ticket;
    const cancel = new AbortController();
    readCancellation = cancel;
    try {
      let deadline: ReturnType<typeof setTimeout> | undefined;
      const next = await Promise.race([
        deps.read(),
        new Promise<never>((_, reject) => {
          deadline = setTimeout(() => reject(new Error("TEAMS_PEOPLE_UNAVAILABLE")), 15_000);
          cancel.signal.addEventListener(
            "abort",
            () => reject(new Error("ACCOUNT_AUTH_REQUIRED")),
            { once: true },
          );
        }),
      ]).finally(() => clearTimeout(deadline));
      if (!running || deps.lifetime.aborted || ticket !== currentTicket) return;
      if (next && !deps.current(next)) return;
      replaceIdentity(next);
      publish(next ? "ready" : "signed-out");
    } catch (error) {
      // A network failure does not erase drafts for the still-current account.
      if (running && currentTicket === ticket && (!identity || !deps.current(identity))) {
        requests.abort();
        identity = null;
        publish("unavailable", error instanceof PeopleUnavailable ? error.reason : "unreachable");
      }
    } finally {
      if (readCancellation === cancel) readCancellation = null;
      pending = false;
      if (currentTicket !== ticket && running) queueMicrotask(() => void refresh());
    }
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    start() {
      const unsubscribe = deps.subscribe(retire);
      const stop = () => {
        running = false;
        ticket += 1;
        readCancellation?.abort();
        clearInterval(timer);
        unsubscribe();
        deps.lifetime.removeEventListener("abort", retiredInstallation);
        requests.abort();
        requests = new AbortController();
      };
      const retiredInstallation = () => {
        stop();
        identity = null;
        publish("unavailable");
      };
      deps.lifetime.addEventListener("abort", retiredInstallation, { once: true });
      if (deps.lifetime.aborted) retiredInstallation();
      return stop;
    },
    setActive(active: boolean) {
      clearInterval(timer);
      running = active && !deps.lifetime.aborted;
      if (!running) readCancellation?.abort();
      publish(snapshot.phase, snapshot.reason);
      if (running) {
        void refresh();
        timer = setInterval(() => void refresh(), 10_000);
      }
    },
  };
}
