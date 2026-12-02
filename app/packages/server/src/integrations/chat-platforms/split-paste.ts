/**
 * Telegram clients split a long paste into several messages of up to 4096 characters,
 * sometimes more than a second apart. Without merging, the first part becomes its own
 * agent turn and the rest queue behind it as unrelated turns.
 *
 * Portions Copyright (c) 2025 Nous Research (MIT).
 *
 * Only a part at or above `thresholdChars` can have a continuation, so ordinary short
 * messages pass through with no delay. A shorter part ends the paste. Every part's
 * promise settles with the merged delivery, so a transport that acknowledges after its
 * handler returns never acknowledges a part whose text was not yet admitted.
 */
export interface SplitPasteOptions {
  /** A part this long may continue. Telegram's cap is 4096. */
  thresholdChars?: number;
  /** Quiet time to wait for a continuation after a part that may continue. */
  quietMs?: number;
  /** The merged text never exceeds this; a larger paste becomes more than one turn. */
  maxChars?: number;
  maxParts?: number;
}
interface Batch {
  parts: string[];
  length: number;
  deliver: (text: string) => Promise<void>;
  waiters: { resolve: () => void; reject: (error: unknown) => void }[];
  timer?: ReturnType<typeof setTimeout>;
}
export interface SplitPasteOffer {
  /** Sender and conversation. */
  key: string;
  text: string;
  deliver: (text: string) => Promise<void>;
  /** Send alone: a stop command never waits behind, or merges into, a paste. */
  bypass?: boolean;
}

export function createSplitPasteMerger(options: SplitPasteOptions = {}) {
  const threshold = options.thresholdChars ?? 4_000;
  const quietMs = options.quietMs ?? 2_000;
  const maxChars = options.maxChars ?? 40_000;
  const maxParts = options.maxParts ?? 10;
  const batches = new Map<string, Batch>();
  let closed = false;

  async function flush(key: string, batch: Batch) {
    if (batches.get(key) === batch) batches.delete(key);
    if (batch.timer) clearTimeout(batch.timer);
    try {
      await batch.deliver(batch.parts.join("\n"));
      for (const waiter of batch.waiters) waiter.resolve();
    } catch (error) {
      for (const waiter of batch.waiters) waiter.reject(error);
    }
  }
  function arm(key: string, batch: Batch) {
    if (batch.timer) clearTimeout(batch.timer);
    batch.timer = setTimeout(() => void flush(key, batch), quietMs);
    batch.timer.unref?.();
  }
  function offer(input: SplitPasteOffer): Promise<void> {
    const { key, text, deliver } = input;
    if (closed) return Promise.reject(new Error("CHANNEL_GRANT_REVOKED"));
    if (input.bypass) return deliver(text);
    const open = batches.get(key);
    if (!open) {
      if (text.length < threshold) return deliver(text);
      const batch: Batch = { parts: [text], length: text.length, deliver, waiters: [] };
      batches.set(key, batch);
      arm(key, batch);
      return new Promise<void>((resolve, reject) => batch.waiters.push({ resolve, reject }));
    }
    if (open.parts.length >= maxParts || open.length + text.length + 1 > maxChars) {
      // Close the full batch; this part starts a new paste.
      void flush(key, open);
      return offer(input);
    }
    open.parts.push(text);
    open.length += text.length + 1;
    const settled = new Promise<void>((resolve, reject) =>
      open.waiters.push({ resolve, reject }),
    );
    if (text.length >= threshold) arm(key, open);
    else void flush(key, open);
    return settled;
  }
  return {
    offer,
    /** Discards unsent parts; their promises reject so nothing is acknowledged. */
    close() {
      closed = true;
      for (const [key, batch] of batches) {
        batches.delete(key);
        if (batch.timer) clearTimeout(batch.timer);
        for (const waiter of batch.waiters) waiter.reject(new Error("CHANNEL_GRANT_REVOKED"));
      }
    },
  };
}
