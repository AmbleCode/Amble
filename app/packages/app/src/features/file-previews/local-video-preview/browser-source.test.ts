import { afterEach, describe, expect, it, vi } from "vitest";
import { loadBrowserVideoSource } from "./browser-source";

afterEach(() => vi.restoreAllMocks());

describe("browser video source", () => {
  it("downloads the authorized file once for local playback", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      blob: async () => new Blob(["video"], { type: "video/mp4" }),
    } as Response);
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:clip");

    const url = await loadBrowserVideoSource(
      "http://127.0.0.1:6767/api/files/download?token=once",
      null,
      new AbortController().signal,
    );

    expect(url).toBe("blob:clip");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
  });

  it("does not expose failed download responses as video", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false } as Response);
    await expect(
      loadBrowserVideoSource("http://localhost/file", null, new AbortController().signal),
    ).rejects.toThrow("Could not load this video.");
  });
});
