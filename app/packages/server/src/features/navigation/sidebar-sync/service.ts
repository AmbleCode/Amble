import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  SIDEBAR_SYNC_MAX_BYTES,
  SidebarSyncEntriesSchema,
  compareSidebarSyncEntries,
  type SidebarSyncEntries,
} from "@getpaseo/protocol/sidebar-sync";

export type SidebarSyncErrorCode =
  | "permission_denied"
  | "SIDEBAR_SYNC_INVALID"
  | "SIDEBAR_SYNC_UNAVAILABLE";
export class SidebarSyncError extends Error {
  constructor(readonly code: SidebarSyncErrorCode) {
    super(code);
    this.name = "SidebarSyncError";
  }
}
export type SidebarSyncAuthorization = () => boolean;
function requireAccess(authorized: SidebarSyncAuthorization): void {
  if (!authorized()) throw new SidebarSyncError("permission_denied");
}
export interface SidebarSyncStorage {
  read(): Promise<unknown | undefined>;
  write(entries: SidebarSyncEntries, authorized: SidebarSyncAuthorization): Promise<void>;
}
export interface SidebarSyncHost {
  exchange(
    changes: SidebarSyncEntries,
    seed: SidebarSyncEntries | undefined,
    authorized: SidebarSyncAuthorization,
  ): Promise<SidebarSyncEntries>;
}

/** Separate from host configuration: presentation never becomes a filesystem or RPC grant. */
export function createSidebarSyncFileStorage(filePath: string): SidebarSyncStorage {
  return {
    async read() {
      try {
        const info = await stat(filePath);
        if (info.size > SIDEBAR_SYNC_MAX_BYTES) throw new SidebarSyncError("SIDEBAR_SYNC_INVALID");
        const bytes = await readFile(filePath);
        if (bytes.byteLength > SIDEBAR_SYNC_MAX_BYTES)
          throw new SidebarSyncError("SIDEBAR_SYNC_INVALID");
        return JSON.parse(bytes.toString("utf8")) as unknown;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
        throw error;
      }
    },
    async write(entries, authorized) {
      const temporary = `${filePath}.${randomUUID()}.tmp`;
      try {
        await mkdir(dirname(filePath), { recursive: true });
        requireAccess(authorized);
        await writeFile(temporary, JSON.stringify(entries), {
          encoding: "utf8",
          mode: 0o600,
          flag: "wx",
        });
        // This is the mutation's admission point. A later revocation still suppresses its reply.
        requireAccess(authorized);
        await rename(temporary, filePath);
      } finally {
        await rm(temporary, { force: true }).catch(() => {});
      }
    },
  };
}

/** One host-owned instance serializes read/merge/atomic persistence across all sessions. */
export class SidebarSyncService implements SidebarSyncHost {
  private pending: Promise<void> = Promise.resolve();
  private entries: SidebarSyncEntries | undefined;
  private loaded = false;
  constructor(private readonly storage: SidebarSyncStorage) {}

  exchange(
    changes: SidebarSyncEntries,
    seed: SidebarSyncEntries | undefined,
    authorized: SidebarSyncAuthorization,
  ): Promise<SidebarSyncEntries> {
    const operation = this.pending.then(async () => {
      try {
        requireAccess(authorized);
        // Revalidate even direct typed callers; never report source values in errors.
        const parsedChanges = SidebarSyncEntriesSchema.safeParse(changes);
        const parsedSeed =
          seed === undefined ? undefined : SidebarSyncEntriesSchema.safeParse(seed);
        if (!parsedChanges.success || (parsedSeed && !parsedSeed.success))
          throw new SidebarSyncError("SIDEBAR_SYNC_INVALID");
        if (!this.loaded) {
          const stored = await this.storage.read();
          requireAccess(authorized);
          if (stored !== undefined) {
            const parsed = SidebarSyncEntriesSchema.safeParse(stored);
            if (!parsed.success) throw new SidebarSyncError("SIDEBAR_SYNC_UNAVAILABLE");
            this.entries = parsed.data;
          }
          this.loaded = true;
        }
        requireAccess(authorized);
        const merged: SidebarSyncEntries = { ...this.entries };
        let changed = false;
        const merge = (incoming: SidebarSyncEntries) => {
          for (const [key, entry] of Object.entries(incoming)) {
            if (!merged[key] || compareSidebarSyncEntries(entry, merged[key]) > 0) {
              merged[key] = entry;
              changed = true;
            }
          }
        };
        if (this.entries === undefined && parsedSeed?.success) merge(parsedSeed.data);
        merge(parsedChanges.data);
        const candidate = SidebarSyncEntriesSchema.safeParse(merged);
        if (!candidate.success) throw new SidebarSyncError("SIDEBAR_SYNC_INVALID");
        if (changed || (this.entries === undefined && parsedSeed?.success)) {
          requireAccess(authorized);
          await this.storage.write(candidate.data, authorized);
          this.entries = candidate.data;
        }
        requireAccess(authorized);
        return structuredClone(candidate.data);
      } catch (error) {
        if (error instanceof SidebarSyncError) throw error;
        throw new SidebarSyncError("SIDEBAR_SYNC_UNAVAILABLE");
      }
    });
    this.pending = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }
}
