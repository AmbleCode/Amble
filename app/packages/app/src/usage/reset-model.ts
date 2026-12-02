import type { UsageResetOutcome } from "@getpaseo/protocol/usage-resets";

export type ResetOperationState =
  | { status: "loading" | "idle" | "confirming" | "pending" }
  | { status: "unknown" }
  | { status: "failed"; message: string }
  | {
      status: "complete";
      outcome: UsageResetOutcome;
      refreshFailed: boolean;
      storageFailed: boolean;
    };

/** One account-scoped attempt, shared by every card and persisted before any mutation. */
export function createResetController(ports: {
  load(): Promise<string | null>;
  save(key: string | null): Promise<void>;
  createKey(): string;
  consume(key: string): Promise<UsageResetOutcome>;
  refresh(): Promise<void>;
}) {
  let state: ResetOperationState = { status: "loading" };
  let attempt: string | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: ResetOperationState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const load = () =>
    ports
      .load()
      .then((key) => {
        attempt = key;
        return publish({ status: key ? "unknown" : "idle" });
      })
      .catch(() =>
        publish({
          status: "failed",
          message: "Reset history could not be read. Retry to check it before requesting a reset.",
        }),
      );
  const ready = load();
  let locked = false;
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async recover() {
      if (locked) return;
      locked = true;
      try {
        if (state.status === "complete" && state.storageFailed) {
          const completed = state;
          try {
            await ports.save(null);
            attempt = null;
            publish({ ...completed, storageFailed: false });
          } catch {
            publish(completed);
          }
        } else {
          publish({ status: "loading" });
          await load();
        }
      } finally {
        locked = false;
      }
    },
    async execute(confirm: () => Promise<boolean>) {
      await ready;
      if (
        locked ||
        state.status === "failed" ||
        (state.status === "complete" && state.storageFailed)
      )
        return;
      locked = true;
      const previous = state;
      try {
        publish({ status: "confirming" });
        let confirmed: boolean;
        try {
          confirmed = await confirm();
        } catch {
          publish({
            status: "failed",
            message: "Confirmation could not open. Retry to try again.",
          });
          return;
        }
        if (!confirmed) {
          publish(previous);
          return;
        }
        publish({ status: "pending" });
        if (!attempt) {
          let key: string;
          try {
            key = ports.createKey();
            await ports.save(key);
          } catch {
            publish({
              status: "failed",
              message:
                "The reset attempt could not be saved. No reset was requested. Retry to try again.",
            });
            return;
          }
          attempt = key;
        }
        let outcome: UsageResetOutcome;
        try {
          outcome = await ports.consume(attempt);
        } catch {
          // Even a client timeout may arrive after the provider consumed the credit.
          publish({ status: "unknown" });
          return;
        }
        let refreshFailed = false;
        try {
          await ports.refresh();
        } catch {
          refreshFailed = true;
        }
        let storageFailed = false;
        try {
          await ports.save(null);
          attempt = null;
        } catch {
          storageFailed = true;
        }
        publish({ status: "complete", outcome, refreshFailed, storageFailed });
      } finally {
        locked = false;
      }
    },
  };
}

export function resetOutcomeCopy(outcome: UsageResetOutcome): string {
  switch (outcome) {
    case "reset":
      return "Reset redeemed. Codex reset the eligible usage limits.";
    case "alreadyRedeemed":
      return "Reset confirmed. This attempt was already redeemed; no additional reset was used.";
    case "nothingToReset":
      return "No usage limit is eligible for a reset right now. No reset was used.";
    case "noCredit":
      return "Codex reports no resets available for this account. No reset was used.";
  }
}
