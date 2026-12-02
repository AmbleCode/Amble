import type { StateStorage } from "zustand/middleware";
import { z } from "zod";
import { artifactKey, mergeLibraryArtifacts, type LibraryArtifact } from "./model";

export const ARTIFACT_CACHE_STORAGE_KEY = "artifact-library-catalog-v1";
const MAX_ENTRIES = 5000;
const MAX_STORAGE_CHARS = 4 * 1024 * 1024;
const text = z.string().max(4096);
const file = {
  id: text,
  label: text,
  path: text,
  mimeType: text,
  byteSize: z.number().nonnegative().optional(),
  capturedAt: z.number().finite().optional(),
};
// Whitelisted fields strip inline images, attachment metadata and transport secrets.
const referenceSchema = z.object({
  serverId: text,
  serverName: text,
  agentId: text,
  agentTitle: text,
  projectId: text,
  projectName: text,
  workspaceId: text,
  workspaceName: text,
  cwd: text,
  archived: z.boolean(),
  mentionedAt: z.number().finite(),
  cursor: z.object({ epoch: text, seq: z.number().int().nonnegative() }).optional(),
  artifact: z.discriminatedUnion("kind", [
    z.object({ ...file, kind: z.literal("generated"), cwd: text, tier: z.literal("deliverable") }),
    z.object({ ...file, kind: z.literal("working"), cwd: text, tier: z.literal("working") }),
    z.object({ ...file, kind: z.literal("file") }),
    z.object({ ...file, kind: z.literal("recording") }),
    z.object({ kind: z.literal("screenshot"), id: text, label: text }),
  ]),
});
const cacheSchema = z.object({
  version: z.literal(1),
  entries: z.array(referenceSchema).max(MAX_ENTRIES),
});

export interface ArtifactCatalogPersistence {
  readHost: (serverId: string) => Promise<readonly LibraryArtifact[]>;
  writeHost: (serverId: string, entries: readonly LibraryArtifact[]) => void;
  removeHost: (serverId: string) => void;
  retainHosts: (serverIds: readonly string[]) => void;
  flush: () => Promise<void>;
}

/** Durable metadata is a hint, never evidence of current permission or file availability. */
export function createArtifactCatalogPersistence(
  storage: StateStorage,
): ArtifactCatalogPersistence {
  const hosts = new Map<string, LibraryArtifact[]>();
  const retired = new Set<string>();
  let hydration: Promise<void> | undefined;
  let writes = Promise.resolve(true);
  let lastWritten: string | null | undefined;
  let retainedHosts: string | undefined;

  const ready = () => {
    hydration ??= (async () => {
      try {
        const raw = await storage.getItem(ARTIFACT_CACHE_STORAGE_KEY);
        lastWritten = raw;
        if (raw === null) return;
        if (raw.length > MAX_STORAGE_CHARS) throw new Error("ARTIFACT_CACHE_TOO_LARGE");
        const decoded = cacheSchema.parse(JSON.parse(raw));
        const references = new Map<string, LibraryArtifact>();
        for (const reference of decoded.entries) {
          mergeLibraryArtifacts(references, [
            { ...reference, key: artifactKey(reference, reference.artifact) },
          ]);
        }
        for (const reference of references.values()) {
          const entries = hosts.get(reference.serverId) ?? [];
          entries.push(reference);
          hosts.set(reference.serverId, entries);
        }
      } catch {
        // Unavailable storage falls back to the original session cache and live scan.
        try {
          await storage.removeItem(ARTIFACT_CACHE_STORAGE_KEY);
        } catch {
          /* Best effort. */
        }
      }
    })();
    return hydration;
  };

  const enqueue = (update: () => void) => {
    const commit = async () => {
      await ready();
      update();
      let entries = [...hosts.values()]
        .flat()
        .sort((a, b) => b.mentionedAt - a.mentionedAt)
        .slice(0, MAX_ENTRIES);
      let raw = JSON.stringify({ version: 1, entries });
      while (raw.length > MAX_STORAGE_CHARS && entries.length) {
        entries = entries.slice(0, Math.floor(entries.length / 2));
        raw = JSON.stringify({ version: 1, entries });
      }
      const next = entries.length ? raw : null;
      if (next === lastWritten) return true;
      if (next) await storage.setItem(ARTIFACT_CACHE_STORAGE_KEY, next);
      else await storage.removeItem(ARTIFACT_CACHE_STORAGE_KEY);
      lastWritten = next;
      return true;
    };
    writes = writes.then(commit).catch(() => {
      /* Cache failure must not prevent reading the authorized host. */
      return false;
    });
  };

  return {
    readHost: async (serverId) => {
      await ready();
      return retired.has(serverId) ? [] : (hosts.get(serverId) ?? []);
    },
    writeHost: (serverId, entries) => {
      retired.delete(serverId);
      const references = new Map<string, LibraryArtifact>();
      for (const entry of entries) {
        const result = referenceSchema.safeParse(entry);
        if (result.success && result.data.serverId === serverId) {
          const reference = result.data;
          mergeLibraryArtifacts(references, [
            { ...reference, key: artifactKey(reference, reference.artifact) },
          ]);
        }
      }
      enqueue(() => hosts.set(serverId, [...references.values()]));
    },
    removeHost: (serverId) => {
      retired.add(serverId);
      enqueue(() => {
        hosts.delete(serverId);
      });
    },
    retainHosts: (serverIds) => {
      const identity = JSON.stringify([...serverIds].sort());
      if (identity === retainedHosts) return;
      retainedHosts = identity;
      const allowed = new Set(serverIds);
      enqueue(() => {
        for (const serverId of hosts.keys()) if (!allowed.has(serverId)) hosts.delete(serverId);
      });
    },
    flush: async () => {
      await writes;
    },
  };
}
