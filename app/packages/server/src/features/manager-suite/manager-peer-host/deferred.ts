import type { LocalManagerPorts } from "../manager-host/index.js";
import { ManagerPeerError } from "../manager-peer/index.js";

type Peers = NonNullable<LocalManagerPorts["peers"]>;
function forward<T extends object>(read: () => T | undefined, names: readonly (keyof T)[]): T {
  return Object.fromEntries(
    names.map((name) => [
      name,
      (...args: unknown[]) => {
        const owner = read();
        if (!owner) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        const member = Reflect.get(owner, name);
        if (typeof member !== "function") throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
        return Reflect.apply(member, owner, args);
      },
    ]),
  ) as T;
}
/** Breaks the bootstrap construction cycle without granting authority or constructing a second runtime. */
export function deferManagerPeers(read: () => Peers | undefined): Peers & { attach(): void } {
  type Listener = Parameters<NonNullable<Peers["runtime"]["execution"]["remote"]>["subscribe"]>[0];
  const subscriptions = new Map<Listener, (() => void) | undefined>();
  const attach = () => {
    const remote = read()?.runtime.execution.remote;
    if (!remote) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
    for (const [listener, off] of subscriptions)
      if (!off) subscriptions.set(listener, remote.subscribe(listener));
  };
  const methods = forward(read, [
    "captureExecutionCurrent",
    "captureAdaptation",
    "sources",
    "readFile",
    "snapshotFile",
    "assertSourceCurrent",
    "filterTaskForDelivery",
    "assertDeliveryCurrent",
    "assertRemoteReviewCurrent",
  ]);
  return {
    ...methods,
    attach,
    runtime: {
      ...forward(() => read()?.runtime, ["catalog", "inspect", "authorize"]),
      execution: {
        remote: {
          ...forward(
            () => read()?.runtime.execution.remote,
            [
              "prepare",
              "start",
              "read",
              "cancel",
              "resume",
              "startReview",
              "qualifyReview",
              "associate",
              "startExecution",
              "applyExecutionPlan",
              "resumeExecution",
              "startExecutionReview",
              "qualifyExecutionReview",
            ],
          ),
          subscribe(listener) {
            subscriptions.set(listener, undefined);
            if (read()) attach();
            return () => {
              subscriptions.get(listener)?.();
              subscriptions.delete(listener);
            };
          },
        },
        delegated: forward(
          () => read()?.runtime.execution.delegated,
          [
            "restoreAuthority",
            "validate",
            "inspectResult",
            "delivery",
            "interruptSuspended",
            "validateReview",
            "dependencies",
            "assertCurrent",
            "validateExecution",
            "validateExecutionReview",
            "executionDependencies",
          ],
        ),
        dependencies: (...args) => {
          const member = read()?.runtime.execution.dependencies;
          if (!member) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
          return member(...args);
        },
        executionDependencies: (...args) => {
          const member = read()?.runtime.execution.executionDependencies;
          if (!member) throw new ManagerPeerError("MANAGER_PEER_UNAVAILABLE");
          return member(...args);
        },
      },
    },
  };
}
