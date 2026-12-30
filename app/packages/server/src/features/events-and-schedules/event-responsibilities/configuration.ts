import { watch, type FSWatcher } from "node:fs";
import { PROJECT_CONFIG_FILE_NAMES } from "../../knowledge-and-memory/project-config-files/index.js";
import { watchablePath } from "../../../utils/watch-directory.js";

const DEFINITION_FILES = new Set<string>([...PROJECT_CONFIG_FILE_NAMES, "package.json"]);

/** Observe approved registered workspace definitions, never runtime lifecycle updates. */
export class ResponsibilityConfigurationObserver {
  private readonly watchers = new Map<string, FSWatcher>();
  private readonly listeners = new Set<() => void>();
  private readonly failed = new Set<string>();
  private disposed = false;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  async observe(approvedDirectory: string): Promise<boolean> {
    const watchPath = await watchablePath(approvedDirectory);
    if (this.disposed || this.failed.has(approvedDirectory)) return false;
    if (this.watchers.has(approvedDirectory)) return true;
    try {
      const watcher = watch(watchPath, { persistent: false }, (_event, filename) => {
        if (!filename || DEFINITION_FILES.has(String(filename)))
          for (const listener of this.listeners) listener();
      });
      watcher.on("error", () => {
        this.failed.add(approvedDirectory);
        watcher.close();
        this.watchers.delete(approvedDirectory);
        for (const listener of this.listeners) listener();
      });
      this.watchers.set(approvedDirectory, watcher);
      return true;
    } catch {
      this.failed.add(approvedDirectory);
      return false;
    }
  }
  dispose(): void {
    this.disposed = true;
    for (const watcher of this.watchers.values()) watcher.close();
    this.watchers.clear();
    this.listeners.clear();
    this.failed.clear();
  }
}
