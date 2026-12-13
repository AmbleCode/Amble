import { beforeEach, describe, expect, it, vi } from "vitest";

const setImageAsync = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("expo-clipboard", () => ({ setImageAsync }));

import { copyImageToClipboard } from "./copy-image";

describe("copying a picture", () => {
  beforeEach(() => setImageAsync.mockClear());

  it("puts the picture's own bytes on the clipboard", async () => {
    await expect(copyImageToClipboard("data:image/png;base64,iVBORw0=")).resolves.toBe(true);
    expect(setImageAsync).toHaveBeenCalledExactlyOnceWith("iVBORw0=");
  });

  it("lets a later copy win over a slower earlier one", async () => {
    const earlier = copyImageToClipboard("data:image/png;base64,first");
    const later = copyImageToClipboard("data:image/png;base64,second");
    await expect(Promise.all([earlier, later])).resolves.toEqual([false, true]);
    expect(setImageAsync).toHaveBeenCalledExactlyOnceWith("second");
  });
});
