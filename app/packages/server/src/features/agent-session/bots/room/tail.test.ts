import { describe, expect, it, vi } from "vitest";
import { createRoomTailReader, type RoomTailPorts } from "./tail.js";

const page = (count: number, hasOlder = false) => ({
  rows: Array.from({ length: count }, (_, index) => ({
    seqEnd: index + 1,
    timestamp: "2026-12-30T00:00:00.000Z",
    item: { type: "assistant_message" as const, text: `m${index + 1}` },
  })),
  hasOlder,
});

function ports(over: Partial<RoomTailPorts> = {}): RoomTailPorts {
  return {
    isLoaded: () => false,
    readCachedPage: async () => null,
    readStoredTail: async () => null,
    ...over,
  };
}

describe("room tail", () => {
  it("asks the store only for the bounded window of an unloaded conversation", async () => {
    const readStoredTail = vi.fn(async () => page(2, true));
    const result = await createRoomTailReader(ports({ readStoredTail }))("a", 200);
    expect(readStoredTail).toHaveBeenCalledWith("a", 200);
    expect(result.hasOlder).toBe(true);
    expect(result.rows.map((row) => row.seq)).toEqual([1, 2]);
  });

  it("uses the history snapshot for an unloaded conversation and bounds it", async () => {
    const readStoredTail = vi.fn(async () => page(1));
    const reader = createRoomTailReader(
      ports({ readCachedPage: async () => page(5), readStoredTail }),
    );
    const result = await reader("a", 3);
    expect(readStoredTail).not.toHaveBeenCalled();
    expect(result.rows.map((row) => row.seq)).toEqual([3, 4, 5]);
    expect(result.hasOlder).toBe(true);
  });

  it("skips the snapshot for a loaded conversation", async () => {
    const readCachedPage = vi.fn(async () => page(1));
    const reader = createRoomTailReader(
      ports({ isLoaded: () => true, readCachedPage, readStoredTail: async () => page(0) }),
    );
    expect(await reader("a", 3)).toEqual({ rows: [], hasOlder: false });
    expect(readCachedPage).not.toHaveBeenCalled();
  });

  it("reports an unknown conversation as unavailable, not empty", async () => {
    expect((await createRoomTailReader(ports())("a", 3)).unavailable).toBe(true);
    const empty = createRoomTailReader(ports({ readStoredTail: async () => page(0) }));
    expect((await empty("a", 3)).unavailable).toBe(true);
  });
});
