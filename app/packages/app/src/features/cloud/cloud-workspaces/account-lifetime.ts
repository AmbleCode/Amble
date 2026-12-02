type AccountReason = "initial-discovery" | "retirement";

/** One mounted Cloud surface owns this subscription; nothing starts at import time. */
export function openCloudAccountLifetime<
  Model extends { retire(): void; refresh(): Promise<unknown> },
>(options: {
  getGeneration(): number;
  subscribeAccount(listener: (reason: AccountReason) => void): () => void;
  create(): Model;
}) {
  let generation = options.getGeneration();
  let snapshot = { revision: 0, model: options.create() };
  const listeners = new Set<() => void>();
  let stop: (() => void) | undefined;

  function replace(reason: AccountReason) {
    generation = options.getGeneration();
    // The account owner proves first discovery is the same startup account.
    // Retain mounted drafts/reviews and retry reads only; never replay writes.
    if (reason === "initial-discovery") {
      void snapshot.model.refresh();
      return;
    }
    const previous = snapshot.model;
    // Fence old responses and actions synchronously, before React can remount.
    previous.retire();
    snapshot = { revision: snapshot.revision + 1, model: options.create() };
    for (const listener of Array.from(listeners)) listener();
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!stop) {
        stop = options.subscribeAccount(replace);
        // A change between render and subscription has no provable discovery
        // reason. Retire conservatively instead of retaining an old account.
        if (generation !== options.getGeneration()) replace("retirement");
      }
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          stop?.();
          stop = undefined;
        }
      };
    },
  };
}
