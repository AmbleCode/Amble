export const FIRST_LOAD_WALKTHROUGH_KEY = "amble.product-help.walkthrough-offered.v1";
export const FIRST_LOAD_WALKTHROUGH_ROUTE = "/walkthrough";

export interface WalkthroughOfferStorage {
  read(): Promise<string | null>;
  markOffered(): Promise<void>;
}

export interface FirstLoadWalkthroughOffer {
  subscribe(listener: () => void): () => void;
  getSnapshot(): boolean;
  initialize(): Promise<void>;
  dismiss(): void;
}

/** Device persistence records presentation; visibility lasts only for this app session. */
export function createFirstLoadWalkthroughOffer(
  storage: WalkthroughOfferStorage,
): FirstLoadWalkthroughOffer {
  let visible = false;
  let dismissed = false;
  let initialization: Promise<void> | undefined;
  const listeners = new Set<() => void>();
  function publish(next: boolean) {
    if (visible === next) return;
    visible = next;
    for (const listener of listeners) listener();
  }
  function initialize(): Promise<void> {
    initialization ??= (async () => {
      try {
        if ((await storage.read()) !== null) return;
        await storage.markOffered();
        publish(!dismissed);
      } catch {
        // Optional help must not block Library or repeatedly nag when storage is unavailable.
        publish(false);
      }
    })();
    return initialization;
  }
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => visible,
    initialize,
    dismiss() {
      dismissed = true;
      publish(false);
      // Opening the refresher directly also consumes an as-yet-unseen offer.
      void initialize();
    },
  };
}
