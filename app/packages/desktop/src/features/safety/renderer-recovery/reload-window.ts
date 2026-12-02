import type { WebContents } from "electron";

type ProcessContents = Pick<WebContents, "id" | "isDestroyed" | "getOSProcessId">;

export function reloadApplicationWindow(options: {
  contents: ProcessContents & Pick<WebContents, "forcefullyCrashRenderer" | "getURL" | "reload">;
  allContents: () => ProcessContents[];
  initialLoad: () => Promise<unknown>;
}): (unresponsive: boolean) => void | Promise<unknown> {
  return (unresponsive) => {
    const { contents } = options;
    if (unresponsive) {
      const pid = contents.getOSProcessId();
      const shared = options
        .allContents()
        .some(
          (other) =>
            other.id !== contents.id && !other.isDestroyed() && other.getOSProcessId() === pid,
        );
      // Electron's supported hung-renderer restart; only after the dialog choice.
      // Shared renderer processes retain a normal reload to protect other views.
      if (pid > 0 && !shared) contents.forcefullyCrashRenderer();
    }
    if (contents.getURL()) return contents.reload();
    return options.initialLoad();
  };
}
