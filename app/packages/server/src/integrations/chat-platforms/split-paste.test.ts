import { describe, expect, it, vi } from "vitest";
import { createSplitPasteMerger } from "./split-paste.js";

const long = (character: string) => character.repeat(4_096);

describe("split Telegram paste merging", () => {
  it("passes ordinary messages through at once", async () => {
    const merger = createSplitPasteMerger({ quietMs: 5_000 });
    const deliver = vi.fn(async () => undefined);
    await merger.offer({ key: "a", text: "hello", deliver });
    expect(deliver).toHaveBeenCalledExactlyOnceWith("hello");
  });
  it("merges a long paste split across messages into one delivery, ending on a short part", async () => {
    const merger = createSplitPasteMerger({ quietMs: 5_000 });
    const deliver = vi.fn(async () => undefined);
    const parts = [
      merger.offer({ key: "a", text: long("a"), deliver }),
      merger.offer({ key: "a", text: long("b"), deliver: vi.fn(async () => undefined) }),
      merger.offer({ key: "a", text: "the end", deliver: vi.fn(async () => undefined) }),
    ];
    await Promise.all(parts);
    expect(deliver).toHaveBeenCalledOnce();
    expect(deliver).toHaveBeenCalledWith(`${long("a")}\n${long("b")}\nthe end`);
  });
  it("delivers after a quiet period and settles every part only after admission", async () => {
    vi.useFakeTimers();
    try {
      const merger = createSplitPasteMerger({ quietMs: 1_000 });
      let finish!: () => void;
      const deliver = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish = resolve;
          }),
      );
      let settled = 0;
      void merger.offer({ key: "a", text: long("a"), deliver }).then(() => settled++);
      void merger
        .offer({ key: "a", text: long("b"), deliver: vi.fn(async () => undefined) })
        .then(() => settled++);
      await vi.advanceTimersByTimeAsync(999);
      expect(deliver).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1_001);
      expect(deliver).toHaveBeenCalledWith(`${long("a")}\n${long("b")}`);
      expect(settled).toBe(0);
      finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("fails every part when admission fails, so none is acknowledged", async () => {
    const merger = createSplitPasteMerger({ quietMs: 5_000 });
    const deliver = vi.fn(async () => {
      throw new Error("CHANNEL_QUEUE_FULL");
    });
    const first = merger.offer({ key: "a", text: long("a"), deliver });
    const last = merger.offer({ key: "a", text: "tail", deliver: vi.fn() });
    await expect(first).rejects.toThrow("CHANNEL_QUEUE_FULL");
    await expect(last).rejects.toThrow("CHANNEL_QUEUE_FULL");
  });
  it("keeps senders and threads apart and never holds or merges a stop command", async () => {
    const merger = createSplitPasteMerger({ quietMs: 5_000 });
    const paste = vi.fn(async () => undefined);
    const held = merger.offer({ key: "a", text: long("a"), deliver: paste });
    const other = vi.fn(async () => undefined);
    await merger.offer({ key: "b", text: "hi", deliver: other });
    expect(other).toHaveBeenCalledWith("hi");
    const stop = vi.fn(async () => undefined);
    await merger.offer({ key: "a", text: "/stop", deliver: stop, bypass: true });
    expect(stop).toHaveBeenCalledWith("/stop");
    expect(paste).not.toHaveBeenCalled();
    merger.close();
    await expect(held).rejects.toThrow("CHANNEL_GRANT_REVOKED");
  });
  it("starts a new paste instead of exceeding the maximum merged size", async () => {
    const merger = createSplitPasteMerger({ quietMs: 5_000, maxChars: 9_000 });
    const first = vi.fn(async () => undefined);
    const second = vi.fn(async () => undefined);
    const a = merger.offer({ key: "a", text: long("a"), deliver: first });
    const b = merger.offer({ key: "a", text: long("b"), deliver: vi.fn(async () => undefined) });
    const c = merger.offer({ key: "a", text: long("c"), deliver: second });
    const d = merger.offer({ key: "a", text: "end", deliver: vi.fn(async () => undefined) });
    await Promise.all([a, b, c, d]);
    expect(first).toHaveBeenCalledWith(`${long("a")}\n${long("b")}`);
    expect(second).toHaveBeenCalledWith(`${long("c")}\nend`);
  });
});
