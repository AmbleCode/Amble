import { resolve } from "node:path";
import { performance } from "node:perf_hooks";
import type { PaseoConfig } from "@getpaseo/protocol/paseo-config-schema";

/** Display definitions only. Never reuse this data for execution or admission. */
export interface ScriptDefinitionSource {
  read(directory: string, fresh: boolean, load: () => PaseoConfig | null): PaseoConfig | null;
  invalidate(): void;
}

/**
 * Share discovery across background update bursts, including different clients.
 * Explicit reads bypass reuse and replace the background value. No watcher/timer
 * is needed: the next background read revalidates after at most 500 ms.
 */
export function createScriptDefinitionSource(
  now: () => number = () => performance.now(),
): ScriptDefinitionSource {
  const entries = new Map<string, { config: PaseoConfig | null; readAt: number; bytes: number }>();
  let retainedBytes = 0;
  function remove(key: string) {
    retainedBytes -= entries.get(key)?.bytes ?? 0;
    entries.delete(key);
  }
  return {
    read(directory, fresh, load) {
      const key = resolve(directory);
      const entry = entries.get(key);
      if (!fresh && entry && now() - entry.readAt < 500) return entry.config;
      // A failed read must never leave an older successful definition reusable.
      remove(key);
      const config = load();
      const bytes = Buffer.byteLength(JSON.stringify(config));
      // Large saved definitions stay readable, without retaining their memory.
      if (bytes > 256 * 1024) return config;
      while (entries.size >= 64 || retainedBytes + bytes > 2 * 1024 * 1024) {
        remove(entries.keys().next().value!);
      }
      entries.set(key, { config, readAt: now(), bytes });
      retainedBytes += bytes;
      return config;
    },
    invalidate() {
      entries.clear();
      retainedBytes = 0;
    },
  };
}
