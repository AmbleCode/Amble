import { describe, expect, it, vi } from "vitest";
import { MARKER_FILE_NAME, prepareFileChallenge, validMarkerPath } from "./file-challenge";

describe("remote-model project file challenge", () => {
  it("reads only the dedicated disposable marker through the selected host client", async () => {
    const readFile = vi.fn(async () => ({
      bytes: new TextEncoder().encode("abcDEF0123456789_123456789\n"),
    }));
    const result = await prepareFileChallenge(
      { readFile },
      "/approved/disposable",
      MARKER_FILE_NAME,
    );
    expect(result).toEqual({
      relativePath: MARKER_FILE_NAME,
      expected: "abcDEF0123456789_123456789",
    });
    expect(readFile).toHaveBeenCalledWith("/approved/disposable", MARKER_FILE_NAME, undefined, 256);
  });

  it("rejects arbitrary paths and malformed fixture content before dispatch", async () => {
    expect(validMarkerPath("../../private.txt")).toBe(false);
    expect(validMarkerPath("package.json")).toBe(false);
    const readFile = vi.fn(async () => ({ bytes: new TextEncoder().encode("short\n") }));
    await expect(prepareFileChallenge({ readFile }, "/approved", MARKER_FILE_NAME)).rejects.toThrow(
      "MARKER_FILE_INVALID",
    );
    expect(readFile).toHaveBeenCalledTimes(1);
  });
});
