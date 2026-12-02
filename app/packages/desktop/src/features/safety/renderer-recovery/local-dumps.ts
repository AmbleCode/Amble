import type { App, CrashReporter } from "electron";
import type { CrashWriter } from "./crash-log.js";

export function startLocalCrashDumps(options: {
  app: Pick<App, "getPath">;
  reporter: Pick<CrashReporter, "start">;
  isStoreBuild: boolean;
  record: CrashWriter;
}): void {
  if (options.isStoreBuild) {
    options.record({ event: "crash-dumps-unavailable" });
    return;
  }
  try {
    // Electron owns this local directory; its absolute path never enters crash.log.
    if (!options.app.getPath("crashDumps")) throw new Error("CRASH_DUMPS_UNAVAILABLE");
    // No endpoint, environment/config overrides, annotations or renderer API.
    // Electron documents local collection without submission with this option.
    options.reporter.start({ uploadToServer: false, ignoreSystemCrashHandler: true });
    options.record({ event: "crash-dumps-local" });
  } catch {
    options.record({ event: "crash-dumps-unavailable" });
  }
}
