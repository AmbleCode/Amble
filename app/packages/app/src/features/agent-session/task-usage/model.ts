export function knownAmount(value: number | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function reportedAmount(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value.toLocaleString("en-US", { maximumFractionDigits: 4 })
    : "Unknown";
}

export function warningAmount(draft: string): number | null {
  if (!/^\d+(?:\.\d{1,4})?$/.test(draft.trim())) return null;
  const amount = Number(draft);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export interface WarningRecord {
  draft: string;
  threshold: number | null;
}

export function costWarningReached(
  threshold: number | null,
  cost: number | null | undefined,
): boolean {
  return (
    threshold !== null && typeof cost === "number" && Number.isFinite(cost) && cost >= threshold
  );
}

export interface WarningStorage {
  read(): Promise<WarningRecord | null>;
  write(value: WarningRecord): Promise<void>;
}

export function openWarningForm(storage: WarningStorage) {
  let state = {
    draft: "",
    threshold: null as number | null,
    ready: false,
    saveStatus: "idle" as "idle" | "pending" | "saved" | "failed",
    error: null as string | null,
  };
  let edited = false;
  let queue = Promise.resolve();
  const listeners = new Set<() => void>();
  const publish = (next: typeof state) => {
    state = next;
    listeners.forEach((listener) => listener());
  };
  const persist = (draft: string) => {
    queue = queue
      .then(() => storage.write({ draft, threshold: state.threshold }))
      .catch(() => {
        publish({ ...state, error: "Could not save on this device. Retry saving." });
      });
  };
  const loaded = storage
    .read()
    .then((record) => publish({ ...state, ...(edited ? {} : record), ready: true }))
    .catch(() =>
      publish({
        ...state,
        ready: true,
        error: "Could not load the saved warning. Retry by reopening.",
      }),
    );
  return {
    loaded,
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    edit(draft: string) {
      edited = true;
      publish({ ...state, draft, error: null });
      if (state.ready) persist(draft);
    },
    save() {
      if (!state.ready || state.saveStatus === "pending") return;
      const threshold = state.draft.trim() === "" ? null : warningAmount(state.draft);
      if (threshold === null && state.draft.trim() !== "") {
        publish({ ...state, error: "Enter a positive USD amount with up to four decimals." });
        return;
      }
      const draft = state.draft;
      publish({ ...state, saveStatus: "pending", error: null });
      queue = queue
        .then(() => storage.write({ draft, threshold }))
        .then(() => publish({ ...state, threshold, saveStatus: "saved", error: null }))
        .catch(() =>
          publish({
            ...state,
            saveStatus: "failed",
            error: "Could not save on this device. Retry saving.",
          }),
        );
    },
    settled: () => queue,
  };
}
