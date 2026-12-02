// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";

const picker = vi.hoisted(() => ({
  launchImageLibraryAsync: vi.fn(),
  getPendingResultAsync: vi.fn(),
  // Broad library authorization is denied: the system picker must not depend on it.
  useMediaLibraryPermissions: vi.fn(() => [
    { status: "denied", granted: false, canAskAgain: false },
    vi.fn(async () => ({ status: "denied", granted: false })),
  ]),
  requestMediaLibraryPermissionsAsync: vi.fn(),
  getMediaLibraryPermissionsAsync: vi.fn(),
}));
vi.mock("expo-image-picker", () => ({
  ...picker,
  PermissionStatus: { UNDETERMINED: "undetermined", GRANTED: "granted", DENIED: "denied" },
}));
const alert = vi.hoisted(() => vi.fn());
vi.mock("react-native", () => ({ Alert: { alert } }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const runtime = vi.hoisted(() => ({ web: false, electron: false }));
vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return runtime.web;
  },
}));
const dialog = vi.hoisted(() => ({ pick: vi.fn() }));
vi.mock("@/desktop/host", () => ({
  isElectronRuntime: () => runtime.electron,
  getDesktopHost: () => ({ dialog: { name: "desktop-dialog" } }),
}));
vi.mock("@/hooks/image-attachment-picker", () => ({
  // Keep every selected asset, in order, so retention is observable.
  normalizePickedImageAssets: vi.fn(async (assets: Array<{ uri: string }>) =>
    assets.map((asset) => ({ source: { kind: "uri", uri: asset.uri } })),
  ),
  normalizePickedMediaAssets: vi.fn(async (assets: Array<{ uri: string }>) => ({
    images: [],
    files: assets,
  })),
  pickImagesWithDesktopDialog: dialog.pick,
}));

import { useImageAttachmentPicker } from "./use-image-attachment-picker";

const selection = {
  canceled: false,
  assets: [{ uri: "file:///a.png" }, { uri: "file:///b.jpg" }],
};

beforeEach(() => {
  vi.clearAllMocks();
  runtime.web = false;
  runtime.electron = false;
  picker.getPendingResultAsync.mockResolvedValue(null);
  picker.launchImageLibraryAsync.mockResolvedValue(selection);
});

async function pick() {
  const { result } = renderHook(() => useImageAttachmentPicker());
  let picked: unknown;
  await act(async () => {
    picked = await result.current.pickImages();
  });
  return { picked, result };
}

test("opens the system picker without broad library permission and keeps every selection", async () => {
  const { picked } = await pick();
  expect(picker.launchImageLibraryAsync).toHaveBeenCalledExactlyOnceWith({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    quality: 1,
  });
  expect(picked).toEqual([
    { source: { kind: "uri", uri: "file:///a.png" } },
    { source: { kind: "uri", uri: "file:///b.jpg" } },
  ]);
  // No full-library request, and no permission alert, precedes the scoped picker.
  expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  expect(picker.getMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  expect(picker.useMediaLibraryPermissions).not.toHaveBeenCalled();
  expect(alert).not.toHaveBeenCalled();
});

test("media intake offers Photos videos without requesting broad library access", async () => {
  const { result } = renderHook(() => useImageAttachmentPicker());
  let media: unknown;
  await act(async () => {
    media = await result.current.pickMedia();
  });
  expect(picker.launchImageLibraryAsync).toHaveBeenCalledExactlyOnceWith({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    quality: 1,
  });
  expect(media).toEqual({ images: [], files: selection.assets });
  expect(picker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
});

test("media intake errors do not expose device paths and the next selection can retry", async () => {
  picker.launchImageLibraryAsync.mockRejectedValueOnce(
    new Error("private file:///camera/original.mov"),
  );
  const { result } = renderHook(() => useImageAttachmentPicker());
  await expect(result.current.pickMedia()).rejects.toThrow(
    "IMAGE_ATTACHMENT_PREPARATION_FAILED: Could not open the selected media.",
  );
  await expect(result.current.pickMedia()).resolves.toEqual({
    images: [],
    files: selection.assets,
  });
});

test("a cancelled picker returns nothing and shows no error", async () => {
  picker.launchImageLibraryAsync.mockResolvedValueOnce({ canceled: true, assets: null });
  const { picked } = await pick();
  expect(picked).toBeNull();
  expect(alert).not.toHaveBeenCalled();
});

test("a pending result from a restarted activity is returned without relaunching", async () => {
  picker.getPendingResultAsync.mockResolvedValueOnce({
    canceled: false,
    assets: [{ uri: "file:///restored.png" }],
  });
  const { picked } = await pick();
  expect(picked).toEqual([{ source: { kind: "uri", uri: "file:///restored.png" } }]);
  expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
});

test("a cancelled pending result falls through to a fresh picker", async () => {
  picker.getPendingResultAsync.mockResolvedValueOnce({ canceled: true, assets: null });
  await pick();
  expect(picker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
});

test("a picker failure shows the existing error and the next pick still works", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  picker.launchImageLibraryAsync.mockRejectedValueOnce(new Error("picker unavailable"));
  const { picked, result } = await pick();
  expect(picked).toBeNull();
  expect(alert).toHaveBeenCalledExactlyOnceWith(
    "imageAttachmentPicker.errorTitle",
    "imageAttachmentPicker.failedToSelect",
  );
  let again: unknown;
  await act(async () => {
    again = await result.current.pickImages();
  });
  expect(again).toHaveLength(2);
});

test("a second pick while one is open is ignored", async () => {
  let release!: (value: typeof selection) => void;
  picker.launchImageLibraryAsync.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const { result } = renderHook(() => useImageAttachmentPicker());
  let first!: Promise<unknown>;
  let second: unknown;
  await act(async () => {
    first = result.current.pickImages();
    second = await result.current.pickImages();
  });
  expect(second).toBeNull();
  await act(async () => release(selection));
  expect(await first).toHaveLength(2);
  expect(picker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
});

test("the desktop app keeps its own file dialog and never opens the system picker", async () => {
  runtime.web = true;
  runtime.electron = true;
  dialog.pick.mockResolvedValueOnce([{ source: { kind: "file", path: "/tmp/c.png" } }]);
  const { picked } = await pick();
  expect(dialog.pick).toHaveBeenCalledExactlyOnceWith({ name: "desktop-dialog" });
  expect(picked).toEqual([{ source: { kind: "file", path: "/tmp/c.png" } }]);
  expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
  expect(picker.getPendingResultAsync).not.toHaveBeenCalled();

  dialog.pick.mockResolvedValueOnce([]);
  expect((await pick()).picked).toBeNull();
});
