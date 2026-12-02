// Copied from bendavid/paseo-collab bc58ca1bdd, server/guest-session.ts.
// MIT License, Copyright (c) 2026 Josh Bendavid.
// Modified for Amble: only the snapshot batching.
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";

/** Bound on one snapshot message; the relay caps WebSocket messages at 32 MiB. */
const SNAPSHOT_BATCH_BYTES = 1024 * 1024;
/** Splits a snapshot so no single message grows past the batch size. */
export function snapshotBatches(items: GuestItem[]): GuestItem[][] {
  const batches: GuestItem[][] = [[]];
  let size = 0;
  for (const item of items) {
    const itemSize = JSON.stringify(item).length;
    const current = batches[batches.length - 1]!;
    if (current.length > 0 && size + itemSize > SNAPSHOT_BATCH_BYTES) {
      batches.push([item]);
      size = itemSize;
    } else {
      current.push(item);
      size += itemSize;
    }
  }
  return batches;
}
