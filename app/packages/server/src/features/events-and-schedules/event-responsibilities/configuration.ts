import { watch, type FSWatcher } from "node:fs";
import { PROJECT_CONFIG_FILE_NAMES } from "../../knowledge-and-memory/project-config-files/index.js";

const DEFINITION_FILES = new Set<string>([...PROJECT_CONFIG_FILE_NAMES, "package.json"]);

/** Observe approved registered workspace definitions, never runtime lifecycle updates. */
export class ResponsibilityConfigurationObserver {
  private readonly watchers = new Map<string, FSWatcher>();
  private readonly listeners = new Set<() => void>();
  private readonly failed = new Set<string>();
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  observe(approvedDirectory: string): boolean {
    if (this.failed.has(approvedDirectory)) return false;
    if (this.watchers.has(approvedDirectory)) return true;
    try {
      const watcher = watch(approvedDirectory, { persistent: false }, (_event, filename) => {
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
    for (const watcher of this.watchers.values()) watcher.close();
    this.watchers.clear();
    this.listeners.clear();
    this.failed.clear();
  }
}
