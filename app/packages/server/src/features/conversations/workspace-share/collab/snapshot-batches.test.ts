// Copied from bendavid/paseo-collab bc58ca1bdd, test/links.test.ts.
// MIT License, Copyright (c) 2026 Josh Bendavid.
// Modified for Amble: only the batching test.
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { describe, expect, it } from "vitest";
import { snapshotBatches } from "./snapshot-batches.js";

describe("snapshot batches", () => {
  it("keeps every message under the batch size and loses nothing", () => {
    const big = "x".repeat(400 * 1024);
    const items: GuestItem[] = Array.from({ length: 6 }, (_, i) => ({
      type: "assistant_message",
      text: `${i}${big}`,
    }));

    const batches = snapshotBatches(items);

    expect(batches.map((batch) => batch.length)).toEqual([2, 2, 2]);
    expect(batches.flat()).toEqual(items);
    expect(snapshotBatches([])).toEqual([[]]);
  });
});
