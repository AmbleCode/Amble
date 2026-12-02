import type { SongPageReview } from "@getpaseo/protocol/song-pages";
import { BotsPagesError, BotsPagesReviewWaitError } from "./contracts.js";

export const SONG_REVIEW_WAIT_TIMEOUT_MS = 30000;
interface WaitEntry {
  ownerId: string;
  reviewId: string;
  agentId?: string;
  refresh(): void;
  cancel(): void;
}

/** Feature-owned pending tool promises. The persisted owner decision is the only authority. */
export class BotsReviewWaits {
  private readonly entries = new Set<WaitEntry>();
  private closed = false;

  wait(input: {
    ownerId: string;
    agentId?: string;
    reviewId: string;
    digest: string;
    signal?: AbortSignal;
    probe(): Promise<SongPageReview>;
    onWaiting?(review: SongPageReview): (() => void) | void;
  }): Promise<SongPageReview> {
    const error = (code: ConstructorParameters<typeof BotsPagesReviewWaitError>[0]) =>
      new BotsPagesReviewWaitError(code, input.reviewId, input.digest);
    if (this.closed || input.signal?.aborted) return Promise.reject(error("SONG_PAGES_CANCELLED"));
    if (
      this.entries.size >= 64 ||
      [...this.entries].filter((entry) => entry.ownerId === input.ownerId).length >= 16
    )
      return Promise.reject(error("SONG_PAGES_LIMIT"));
    return new Promise((resolve, reject) => {
      let settled = false;
      let running = false;
      let again = false;
      let projected = false;
      let release: (() => void) | undefined;
      const finish = (review: SongPageReview | null, cause?: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearTimeout(recoveryTimer);
        input.signal?.removeEventListener("abort", abort);
        this.entries.delete(entry);
        try {
          release?.();
        } catch {
          /* Projection disposal cannot change a committed decision. */
        }
        if (cause) reject(cause);
        else resolve(review!);
      };
      const abort = () => finish(null, error("SONG_PAGES_CANCELLED"));
      const project = (review: SongPageReview) => {
        if (projected) return;
        projected = true;
        const cleanup = input.onWaiting?.(review);
        if (typeof cleanup !== "function") return;
        if (!settled) {
          release = cleanup;
          return;
        }
        try {
          cleanup();
        } catch {
          /* Already canceled. */
        }
      };
      const refresh = () => {
        if (settled) return;
        if (running) {
          again = true;
          return;
        }
        running = true;
        void (async () => {
          try {
            for (;;) {
              again = false;
              const review = await input.probe();
              if (settled) return;
              if (review.digest !== input.digest) throw error("SONG_PAGES_REVIEW_CHANGED");
              if (review.decision !== "pending") {
                finish(review);
                return;
              }
              project(review);
              if (!again || settled) return;
            }
          } catch (cause) {
            finish(
              null,
              cause instanceof BotsPagesReviewWaitError
                ? cause
                : error(cause instanceof BotsPagesError ? cause.code : "SONG_PAGES_UNAVAILABLE"),
            );
          } finally {
            running = false;
          }
        })();
      };
      const entry: WaitEntry = {
        ownerId: input.ownerId,
        agentId: input.agentId,
        reviewId: input.reviewId,
        refresh,
        cancel: abort,
      };
      // Register before the first authoritative read so decision-before-subscribe cannot be lost.
      this.entries.add(entry);
      // Recover an unknown committed decision just before the hard deadline.
      // A blocked read/metadata lane cannot extend the provider tool lifetime.
      const recoveryTimer = setTimeout(refresh, SONG_REVIEW_WAIT_TIMEOUT_MS - 250);
      const timer = setTimeout(
        () => finish(null, error("SONG_PAGES_REVIEW_TIMEOUT")),
        SONG_REVIEW_WAIT_TIMEOUT_MS,
      );
      timer.unref?.();
      recoveryTimer.unref?.();
      input.signal?.addEventListener("abort", abort, { once: true });
      if (input.signal?.aborted) abort();
      else refresh();
    });
  }

  changed(scope?: { agentId?: string; reviewId?: string }): void {
    for (const entry of Array.from(this.entries)) {
      if (scope?.agentId && entry.agentId !== scope.agentId) continue;
      if (scope?.reviewId && entry.reviewId !== scope.reviewId) continue;
      entry.refresh();
    }
  }
  dispose(): void {
    this.closed = true;
    for (const entry of Array.from(this.entries)) entry.cancel();
  }
}
