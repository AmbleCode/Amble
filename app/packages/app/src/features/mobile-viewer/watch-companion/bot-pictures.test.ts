import { describe, expect, it, vi } from "vitest";
import {
  createWatchPictures,
  WATCH_PICTURE_MAX_BYTES,
  type WatchPicturePorts,
} from "./bot-pictures";

const png = (bytes: number) => "A".repeat(Math.ceil((bytes * 4) / 3));

function fixture(patch: Partial<WatchPicturePorts> = {}) {
  let now = 0;
  const ready = vi.fn();
  const render = vi.fn(async (_uri: string, _pixels: number) => png(1000));
  const art = vi.fn(async () => ({ uri: "file://sheet.png", credit: "Pet by someone" }));
  const pictures = createWatchPictures({
    now: () => now,
    art,
    render,
    sha256: async () => "ABCDEF0123456789ffff",
    ready,
    ...patch,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  return {
    pictures,
    ready,
    render,
    art,
    settle,
    later: (ms: number) => {
      now += ms;
    },
  };
}

describe("watch pet pictures", () => {
  it("makes a picture once and names it by its bytes", async () => {
    const test = fixture();
    expect(test.pictures.look("pet:cat")).toBeNull();
    expect(test.pictures.look("pet:cat")).toBeNull();
    await test.settle();
    expect(test.pictures.look("pet:cat")).toEqual({
      rev: "abcdef0123456789",
      credit: "Pet by someone",
    });
    expect(test.render).toHaveBeenCalledTimes(1);
    expect(test.ready).toHaveBeenCalledTimes(1);
    expect(test.pictures.data("abcdef0123456789")).toBe(png(1000));
    expect(test.pictures.data("0000000000000000")).toBeNull();
  });

  it("tries a smaller size for a large picture and gives up past the cap", async () => {
    const small = fixture({
      render: vi.fn(async (_uri: string, pixels: number) =>
        png(pixels === 120 ? WATCH_PICTURE_MAX_BYTES + 3000 : 1000),
      ),
    });
    small.pictures.look("pet:cat");
    await small.settle();
    expect(small.pictures.look("pet:cat")).not.toBeNull();

    const large = fixture({ render: async () => png(WATCH_PICTURE_MAX_BYTES + 3000) });
    large.pictures.look("pet:cat");
    await large.settle();
    expect(large.pictures.look("pet:cat")).toBeNull();
    expect(large.ready).not.toHaveBeenCalled();
  });

  it("waits before retrying a missing sheet and forgets changed ones", async () => {
    const missing = fixture({ art: vi.fn(async () => null) });
    missing.pictures.look("mypet:1");
    await missing.settle();
    missing.pictures.look("mypet:1");
    await missing.settle();
    expect(missing.pictures.data("abcdef0123456789")).toBeNull();

    missing.pictures.retry();
    missing.pictures.look("mypet:1");
    await missing.settle();

    const test = fixture();
    test.pictures.look("mypet:1");
    await test.settle();
    test.pictures.forget("mypet:");
    expect(test.pictures.look("mypet:1")).toBeNull();
    await test.settle();
    expect(test.render).toHaveBeenCalledTimes(2);
  });
});
