import { expect, it, vi } from "vitest";
import { reloadApplicationWindow } from "./index.js";

function fixture() {
  const contents = {
    id: 1,
    isDestroyed: () => false,
    getOSProcessId: () => 99,
    forcefullyCrashRenderer: vi.fn(),
    getURL: () => "paseo://app",
    reload: vi.fn(),
  };
  const allContents = vi.fn(() => [contents]);
  const initialLoad = vi.fn(async () => {});
  return {
    contents,
    allContents,
    initialLoad,
    reload: reloadApplicationWindow({ contents, allContents, initialLoad }),
  };
}

it("restarts only the unresponsive window's exclusive renderer after the user's choice", () => {
  const f = fixture();
  f.reload(false);
  expect(f.contents.forcefullyCrashRenderer).not.toHaveBeenCalled();
  f.reload(true);
  expect(f.contents.forcefullyCrashRenderer).toHaveBeenCalledTimes(1);
  expect(f.contents.reload).toHaveBeenCalledTimes(2);
  expect(f.contents.forcefullyCrashRenderer.mock.invocationCallOrder[0]).toBeLessThan(
    f.contents.reload.mock.invocationCallOrder[1]!,
  );
});

it("denies renderer termination if another live view shares its process or the PID is unknown", () => {
  const f = fixture();
  f.allContents.mockReturnValue([f.contents, { ...f.contents, id: 2 }]);
  f.reload(true);
  expect(f.contents.forcefullyCrashRenderer).not.toHaveBeenCalled();
  expect(f.contents.reload).toHaveBeenCalledTimes(1);
  f.contents.getOSProcessId = () => 0;
  f.allContents.mockReturnValue([f.contents]);
  f.reload(true);
  expect(f.contents.forcefullyCrashRenderer).not.toHaveBeenCalled();
});

it("uses the initial trusted app load when the first load never supplied a document URL", async () => {
  const f = fixture();
  f.contents.getURL = () => "";
  await f.reload(false);
  expect(f.initialLoad).toHaveBeenCalledTimes(1);
  expect(f.contents.reload).not.toHaveBeenCalled();
});
