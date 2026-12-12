// Shares are kept apart from pairing, preview access and Owner credentials (ADR-0357). Writes are
// synchronous: an ending is on disk before anyone is told about it. The file is small and local.
// oxlint-disable-next-line paseo/no-sync-io
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { CODES, WorkspaceShareError } from "./error.js";

const ShareRecordSchema = z
  .object({
    id: z.string(),
    createdAt: z.number(),
    workspaceId: z.string(),
    workspaceLabel: z.string(),
    /** The one chat that is shared. */
    agentId: z.string(),
    title: z.string(),
    /**
     * Only a digest of the link's secret is kept. It stays after the share ends so that someone
     * holding the link can be told it ended; it admits nobody then.
     */
    secretDigest: z.string(),
    expiresAt: z.number(),
    /** COMPAT(workspaceShareViewOnly): records made before it have neither and allow sending. */
    mode: z.enum(["view", "send"]).optional(),
    /** How long a renewal lasts: the lifetime chosen when the link was made. */
    durationMs: z.number().optional(),
    failedAttempts: z.number(),
    ended: z.object({ at: z.number(), reason: z.string() }).strict().nullable(),
  })
  .strict();

const FileSchema = z.object({ version: z.literal(1), shares: z.array(ShareRecordSchema) }).strict();

export type ShareRecord = z.infer<typeof ShareRecordSchema>;

const FILE = "shares.json";
const BACKUP = "shares.backup.json";

type Read = { kind: "missing" } | { kind: "damaged" } | { kind: "ok"; shares: ShareRecord[] };

function readShares(file: string): Read {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "ENOENT"
      ? { kind: "missing" }
      : { kind: "damaged" };
  }
  try {
    return { kind: "ok", shares: FileSchema.parse(JSON.parse(text)).shares };
  } catch {
    return { kind: "damaged" };
  }
}

export interface ShareStore {
  /** False when the record exists but cannot be read; no collaborator is then let in. */
  readonly readable: boolean;
  list(): ShareRecord[];
  get(id: string): ShareRecord | undefined;
  /** Applies a change and persists it. The change is discarded if it cannot be saved. */
  update<T>(change: (shares: ShareRecord[]) => T): T;
}

export function createShareStore(directory: string): ShareStore {
  const file = path.join(directory, FILE);
  const backup = path.join(directory, BACKUP);
  const primary = readShares(file);
  const secondary = primary.kind === "ok" ? primary : readShares(backup);
  const readable =
    secondary.kind === "ok" || (primary.kind === "missing" && secondary.kind === "missing");
  let shares: ShareRecord[] = secondary.kind === "ok" ? secondary.shares : [];

  const write = (target: string, value: ShareRecord[]) => {
    const temporary = `${target}.tmp`;
    writeFileSync(temporary, JSON.stringify({ version: 1, shares: value }), { mode: 0o600 });
    renameSync(temporary, target);
  };

  return {
    readable,
    list: () => structuredClone(shares),
    get(id) {
      const found = shares.find((share) => share.id === id);
      return found && structuredClone(found);
    },
    update(change) {
      if (!readable) throw new WorkspaceShareError(CODES.STORAGE_FAILED);
      const next = structuredClone(shares);
      const result = change(next);
      try {
        const checked = FileSchema.parse({ version: 1, shares: next }).shares;
        mkdirSync(directory, { recursive: true, mode: 0o700 });
        // Both copies hold the new state, so falling back to the backup never restores access.
        write(file, checked);
        shares = checked;
        write(backup, checked);
      } catch {
        throw new WorkspaceShareError(CODES.STORAGE_FAILED);
      }
      return result;
    },
  };
}
