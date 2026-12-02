/** @vitest-environment jsdom */
import { afterEach, expect, test, vi } from "vitest";
vi.mock("@/constants/platform", () => ({ isWeb: true }));
import { saveGeneratedArchive } from "./archive-save";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
test.each(["../../secret.zip", "https://host/file.zip", "amble-bad/name.zip", "amble-foo.exe"])(
  "refuses an unsafe generated archive basename: %s",
  async (name) => {
    await expect(saveGeneratedArchive(new Uint8Array([1]), name, () => true)).rejects.toThrow(
      "ARCHIVE_NAME_INVALID",
    );
    expect(document.querySelector("a")).toBeNull();
  },
);
test("generic local export cleans its anchor and URL even if the browser refuses the click", async () => {
  vi.useFakeTimers();
  const create = vi.fn(() => "blob:local-archive");
  const revoke = vi.fn();
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: create });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revoke });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {
    throw new Error("blocked");
  });
  await expect(
    saveGeneratedArchive(new Uint8Array([1]), "amble-app-report-test.zip", () => true),
  ).rejects.toThrow("blocked");
  expect(document.querySelector("a")).toBeNull();
  await vi.advanceTimersByTimeAsync(1000);
  expect(revoke).toHaveBeenCalledWith("blob:local-archive");
});
