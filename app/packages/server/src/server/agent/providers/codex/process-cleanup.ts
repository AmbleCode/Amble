import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { signalProcessTree } from "../../../../utils/tree-kill.js";

const GRACEFUL_MS = 2_000;
const TOTAL_MS = 3_000;

export interface CodexProcessCleanup {
  wait(): Promise<void>;
  confirmed(): Promise<void>;
}

// A deadline bounds the caller's wait, not ownership of the process or pending
// taskkill callbacks. A failed wait stays quarantined until every dispatch and
// the child exit are confirmed; retrying disposal never starts another writer.
export function startCodexProcessCleanup(
  child: ChildProcessWithoutNullStreams,
  onForce: () => void,
  dispatch: typeof signalProcessTree = signalProcessTree,
): CodexProcessCleanup {
  let confirmed = false;
  let exited = child.exitCode !== null || child.signalCode !== null;
  const exit = exited
    ? Promise.resolve()
    : new Promise<void>((resolve) => {
        child.once("exit", () => {
          exited = true;
          resolve();
        });
      });
  const completion = (async () => {
    if (!exited) {
      const signal = (kind: NodeJS.Signals) =>
        Promise.resolve()
          .then(() => dispatch(child, kind))
          .then(
            () => true,
            () => false,
          );
      const graceful = signal("SIGTERM");
      if (
        !(await within(
          Promise.all([graceful, exit]).then(([success]) => success),
          GRACEFUL_MS,
        ))
      ) {
        try {
          onForce();
        } catch {
          /* Logging cannot prevent process cleanup. */
        }
        const force = signal("SIGKILL");
        await Promise.all([graceful, force, exit]);
      }
    }
    confirmed = true;
  })();
  return {
    confirmed: () => completion,
    wait: async () => {
      if (confirmed || (await within(completion, TOTAL_MS))) return;
      throw new Error(
        "CODEX_ACCOUNT_RESUME_FAILED: Codex app-server did not report exit after SIGKILL; process cleanup is unconfirmed. Retry closing this conversation before starting another runtime.",
      );
    },
  };
}

async function within(operation: Promise<unknown>, timeoutMs: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      operation.then((result) => result !== false),
      new Promise<false>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
