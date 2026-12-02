import { expect, test, vi } from "vitest";

const native = vi.hoisted(() => ({ offset: 0, close: vi.fn(), bytes: vi.fn(), read: vi.fn() }));
vi.mock("expo-file-system", () => ({
  File: class {
    size = 800 * 1024 * 1024;
    bytes = native.bytes;
    open() {
      return {
        get offset() {
          return native.offset;
        },
        set offset(value: number) {
          native.offset = value;
        },
        readBytes: native.read,
        close: native.close,
      };
    }
  },
}));
import { selectedNativeFile } from "./selected-file";

test("a large phone file reads one requested range and closes its handle without loading the whole file", async () => {
  native.read.mockReturnValue(new Uint8Array([1, 2, 3]));
  const file = selectedNativeFile("file:///video.mov", "video.mov", "video/quicktime");
  const source = await file.open!();
  expect(source.size).toBe(800 * 1024 * 1024);
  await expect(source.read(1024, 3)).resolves.toEqual(new Uint8Array([1, 2, 3]));
  expect(native.offset).toBe(1024);
  expect(native.read).toHaveBeenCalledWith(3);
  expect(native.bytes).not.toHaveBeenCalled();
  expect(native.close).toHaveBeenCalledOnce();
});
