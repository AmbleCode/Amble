import { expect, it, vi } from "vitest";
import { startLocalCrashDumps } from "./index.js";

it("denies upload: local reporter receives no endpoint, annotations or configurable options", () => {
  const start = vi.fn();
  const getPath = vi.fn(() => "C:/Users/PRIVATE/Crashpad");
  const record = vi.fn(() => true);
  startLocalCrashDumps({ app: { getPath }, reporter: { start }, isStoreBuild: false, record });
  expect(start).toHaveBeenCalledExactlyOnceWith({
    uploadToServer: false,
    ignoreSystemCrashHandler: true,
  });
  expect(start.mock.calls[0]![0]).not.toHaveProperty("submitURL");
  expect(getPath).toHaveBeenCalledWith("crashDumps");
  expect(record).toHaveBeenCalledExactlyOnceWith({ event: "crash-dumps-local" });
  expect(JSON.stringify(record.mock.calls)).not.toContain("PRIVATE");
});

it("never starts collection/upload for Store or unreadable dump paths", () => {
  for (const isStoreBuild of [true, false]) {
    const start = vi.fn();
    const getPath = vi.fn(() => {
      throw new Error("PRIVATE");
    });
    const record = vi.fn(() => true);
    startLocalCrashDumps({ app: { getPath }, reporter: { start }, isStoreBuild, record });
    expect(start).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith({ event: "crash-dumps-unavailable" });
    if (isStoreBuild) expect(getPath).not.toHaveBeenCalled();
  }
});

it("contains reporter initialization errors and reports only unavailable", () => {
  const record = vi.fn(() => true);
  startLocalCrashDumps({
    app: { getPath: () => "/private/crashes" },
    reporter: {
      start: () => {
        throw new Error("PRIVATE");
      },
    },
    isStoreBuild: false,
    record,
  });
  expect(record).toHaveBeenCalledExactlyOnceWith({ event: "crash-dumps-unavailable" });
});
