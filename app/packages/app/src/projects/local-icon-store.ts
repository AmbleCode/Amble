import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import type { ProjectIcon } from "@getpaseo/protocol/messages";
import { PreviewAppIconSchema } from "@getpaseo/protocol/preview-app-icon";
import { projectIconCacheStorage } from "./icon-cache-storage";

const KEY = "@amble:local-project-icons:v1";
const Icon = PreviewAppIconSchema.extend({
  data: z
    .string()
    .min(4)
    .max(699052)
    .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
});
export const localIconKey = (serverId: string, projectId: string) =>
  JSON.stringify([serverId, projectId]);
export const projectIconDataUri = (icon: ProjectIcon | null | undefined) =>
  icon ? `data:${icon.mimeType};base64,${icon.data}` : null;

/** Personal overrides are separate from the disposable cache of host-supplied icons. */
export class LocalProjectIconStore {
  private snapshot: Readonly<Record<string, ProjectIcon>> = {};
  private listeners = new Set<() => void>();
  private loaded: Promise<void> | undefined;
  private queue = Promise.resolve();
  constructor(private storage: Pick<typeof projectIconCacheStorage, "getItem" | "setItem">) {}
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(next: Readonly<Record<string, ProjectIcon>>) {
    this.snapshot = next;
    for (const listener of this.listeners) listener();
  }
  load() {
    this.loaded ??= this.storage.getItem(KEY).then((raw) => {
      const result: Record<string, ProjectIcon> = {};
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          for (const [key, value] of Object.entries(parsed).slice(0, 256)) {
            const icon = Icon.safeParse(value);
            if (icon.success) result[key] = icon.data;
          }
        }
      }
      this.publish(result);
      return undefined;
    });
    return this.loaded;
  }
  set(serverId: string, projectId: string, icon: ProjectIcon | null) {
    const update = this.queue.then(async () => {
      await this.load();
      const key = localIconKey(serverId, projectId);
      const updated = { ...this.snapshot };
      if (icon) updated[key] = Icon.parse(icon);
      else delete updated[key];
      if (Object.keys(updated).length > 256) throw new Error("PROJECT_ICON_LIMIT");
      await this.storage.setItem(KEY, JSON.stringify(updated));
      this.publish(updated);
      return undefined;
    });
    this.queue = update.catch(() => undefined);
    return update;
  }
}
export const localProjectIcons = new LocalProjectIconStore(projectIconCacheStorage);
export function useLocalProjectIcons() {
  useEffect(() => {
    void localProjectIcons.load().catch(() => console.warn("PROJECT_ICON_STORAGE_UNAVAILABLE"));
  }, []);
  return useSyncExternalStore(
    localProjectIcons.subscribe,
    localProjectIcons.getSnapshot,
    localProjectIcons.getSnapshot,
  );
}
