import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadAsync } = vi.hoisted(() => ({ loadAsync: vi.fn() }));

vi.mock("expo-image", () => ({ Image: { loadAsync } }));

// @ts-expect-error The explicit extension picks the native reader; the plain path resolves to the web one here.
import { measureImage } from "./image-size.ts";

describe("measureImage", () => {
  beforeEach(() => {
    loadAsync.mockReset();
  });

  it("returns the natural size and releases the native image", async () => {
    const release = vi.fn();
    loadAsync.mockResolvedValue({ width: 4032, height: 3024, release });

    await expect(measureImage("file:///photo.jpg")).resolves.toEqual({
      width: 4032,
      height: 3024,
    });
    expect(loadAsync).toHaveBeenCalledWith("file:///photo.jpg", {
      maxWidth: 256,
      maxHeight: 256,
    });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("releases the native image when it has no size", async () => {
    const release = vi.fn();
    loadAsync.mockResolvedValue({ width: 0, height: 0, release });

    await expect(measureImage("file:///empty.png")).rejects.toThrow("Image has no size");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("rejects without a native image to release when the load fails", async () => {
    loadAsync.mockRejectedValue(new Error("decode failed"));

    await expect(measureImage("file:///broken.png")).rejects.toThrow("decode failed");
  });
});
