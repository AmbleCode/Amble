import { expect, it, vi } from "vitest";
vi.mock("@/constants/platform", () => ({ isWeb: true }));
import { deviceFileName, saveFileToDevice, DEVICE_FILE_MAX_BYTES } from "./save";

it("uses only a safe basename for a decoded archive member", () => {
  expect(deviceFileName("folder/unsafe:member\u0000.txt")).toBe("unsafe_member_.txt");
  expect(deviceFileName("C:\\private\\image.png")).toBe("image.png");
  expect(deviceFileName("..", "member")).toBe("member");
});
it("refuses oversized bytes before starting a device operation", async () => {
  await expect(
    saveFileToDevice(new Uint8Array(DEVICE_FILE_MAX_BYTES + 1), "file.bin", {
      isActive: () => true,
    }),
  ).rejects.toThrow("DEVICE_FILE_TOO_LARGE");
  await expect(
    saveFileToDevice(new Uint8Array(10), "file.bin", { isActive: () => true, maximumBytes: 9 }),
  ).rejects.toThrow("DEVICE_FILE_TOO_LARGE");
});
it("does nothing for a disposed source", async () => {
  expect(
    await saveFileToDevice(new Uint8Array(4), "file.bin", { isActive: () => false }),
  ).toBeNull();
});
it("cannot expand the hard device cap or accept an invalid caller bound", async () => {
  await expect(
    saveFileToDevice(new Uint8Array(DEVICE_FILE_MAX_BYTES + 1), "file.bin", {
      isActive: () => true,
      maximumBytes: DEVICE_FILE_MAX_BYTES * 2,
    }),
  ).rejects.toThrow("DEVICE_FILE_TOO_LARGE");
  for (const maximumBytes of [NaN, -1]) {
    await expect(
      saveFileToDevice(new Uint8Array(1), "file.bin", {
        isActive: () => true,
        maximumBytes,
      }),
    ).rejects.toThrow("DEVICE_FILE_TOO_LARGE");
  }
});
it("saves past the cap when the caller composed the file itself", async () => {
  const link = { click: vi.fn(), remove: vi.fn(), href: "", download: "" };
  vi.stubGlobal("document", { createElement: () => link, body: { appendChild: vi.fn() } });
  try {
    expect(
      await saveFileToDevice(new Uint8Array(DEVICE_FILE_MAX_BYTES + 1), "chat.md", {
        isActive: () => true,
        unbounded: true,
      }),
    ).toBe("browser");
    expect(link.click).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
