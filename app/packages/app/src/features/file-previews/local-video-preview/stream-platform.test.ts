import { afterEach, expect, test, vi } from "vitest";
import NativeAbortController from "abort-controller/dist/abort-controller";
import type { VideoStreamSource } from "./stream-source";

const native = vi.hoisted(() => ({
  fileMediaOpen: vi.fn<() => Promise<string>>(),
  fileMediaClose: vi.fn(),
  remove: vi.fn(),
}));
vi.mock("expo-modules-core", () => ({
  requireOptionalNativeModule: () => ({
    ...native,
    addListener: () => ({ remove: native.remove }),
  }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "native-video" }));

afterEach(() => vi.clearAllMocks());

test("a cancelled React Native open closes its late loopback gateway", async () => {
  // Vitest otherwise prefers the .web file; exercise the actual native adapter.
  const { exposeVideoStream } = await vi.importActual<typeof import("./stream-platform")>(
    "./stream-platform.ts",
  );
  const controller = new NativeAbortController();
  let opened!: (uri: string) => void;
  native.fileMediaOpen.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        opened = resolve;
      }),
  );
  const source: VideoStreamSource = {
    size: 3,
    mimeType: "video/mp4",
    read: vi.fn(),
    close: vi.fn(),
  };
  const pending = exposeVideoStream(source, controller.signal as unknown as AbortSignal);
  controller.abort();
  opened("http://localhost:1234/video");
  await expect(pending).rejects.toThrow("DOWNLOAD_CANCELLED");
  expect(native.remove).toHaveBeenCalledOnce();
  expect(native.fileMediaClose).toHaveBeenCalledExactlyOnceWith("native-video");
  expect(source.read).not.toHaveBeenCalled();
});
