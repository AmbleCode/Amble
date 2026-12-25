import { createHash } from "node:crypto";

export const OFFER_STATE_PREFIX = "amble.workspace.offer.dismissed:";

/** Dismissal key. A hash, never the raw folder path, is persisted. */
export function offerKey(fsPath: string): string {
  return `${OFFER_STATE_PREFIX}${createHash("sha256").update(fsPath, "utf8").digest("hex").slice(0, 32)}`;
}

export interface OfferPorts {
  enabled(): boolean;
  isTrusted(): boolean;
  hostSelected(): boolean;
  /** The single eligible folder to offer, or undefined (none, multi-root, non-file). */
  folderPath(): string | undefined;
  get(key: string): boolean | undefined;
  set(key: string, value: boolean): PromiseLike<void> | void;
  /** Non-modal message; resolves with the clicked button. */
  show(message: string, ...buttons: string[]): PromiseLike<string | undefined>;
  open(): Promise<unknown>;
}

export const OFFER_OPEN = "Open in Amble";
export const OFFER_LATER = "Not now";
export const OFFER_NEVER = "Don't ask again";

/** At most one non-modal offer per folder per session; nothing runs without a click. */
export function createWorkspaceOffer(ports: OfferPorts) {
  const shown = new Set<string>();
  return {
    async maybeOffer(): Promise<boolean> {
      try {
        if (!ports.enabled() || !ports.isTrusted() || !ports.hostSelected()) return false;
        const path = ports.folderPath();
        if (!path) return false;
        const key = offerKey(path);
        if (shown.has(key) || ports.get(key) === true) return false;
        shown.add(key);
        const choice = await ports.show(
          "Open this folder in Amble so your agents can work on it?",
          OFFER_OPEN,
          OFFER_LATER,
          OFFER_NEVER,
        );
        if (choice === OFFER_NEVER) await ports.set(key, true);
        else if (choice === OFFER_OPEN) await ports.open();
        return true;
      } catch {
        return false;
      }
    },
  };
}
