import { describe, expect, test, vi } from "vitest";
import { createAppUpdateService } from "./app-update-service.js";

describe("staged Amble update isolation", () => {
  test.each([true, false])(
    "does not contact or invoke the inherited updater (packaged=%s)",
    async (isPackaged) => {
      const runtime = {
        configure: vi.fn(),
        checkForUpdates: vi.fn(),
        downloadUpdate: vi.fn(),
        quitAndInstall: vi.fn(),
      };
      const bucket = vi.fn();
      const beforeQuit = vi.fn();
      const reason = "Amble release channel is not configured.";
      const service = createAppUpdateService({
        runtime,
        unavailableReason: reason,
        isPackaged: () => isPackaged,
        now: () => 0,
        bucket,
      });
      const input = { currentVersion: "0.7.2", releaseChannel: "stable" as const };
      for (const intent of ["manual", "automatic"] as const) {
        expect(await service.checkForAppUpdate({ ...input, intent })).toEqual({
          hasUpdate: false,
          readyToInstall: false,
          downloading: false,
          currentVersion: input.currentVersion,
          latestVersion: input.currentVersion,
          body: null,
          date: null,
          errorMessage: reason,
        });
      }
      expect(await service.downloadAndInstallUpdate(input, beforeQuit)).toEqual({
        installed: false,
        version: input.currentVersion,
        message: reason,
      });
      expect(
        await service.installUpdateOnQuit({ ...input, signal: new AbortController().signal }),
      ).toBe(false);
      expect(runtime.configure).not.toHaveBeenCalled();
      expect(runtime.checkForUpdates).not.toHaveBeenCalled();
      expect(runtime.downloadUpdate).not.toHaveBeenCalled();
      expect(runtime.quitAndInstall).not.toHaveBeenCalled();
      expect(bucket).not.toHaveBeenCalled();
      expect(beforeQuit).not.toHaveBeenCalled();
    },
  );
});
