import { createHash, randomUUID } from "node:crypto";
import { open, rename, unlink, lstat, type FileHandle } from "node:fs/promises";
import path from "node:path";

export interface SaveStatus {
  status: "saving" | "complete" | "cancelled" | "error";
  bytes: number;
  total: number;
  code?: string;
  /** Redacted cause for the renderer's log; never a path. */
  detail?: string;
}

const FS_CODES: Array<[ReadonlySet<string>, string]> = [
  [new Set(["ENOSPC", "EDQUOT", "EFBIG"]), "DOWNLOAD_DISK_FULL"],
  [new Set(["EACCES", "EPERM", "EROFS"]), "DOWNLOAD_DESTINATION_DENIED"],
  [new Set(["EBUSY", "ETXTBSY"]), "DOWNLOAD_DESTINATION_BUSY"],
  [new Set(["ENAMETOOLONG", "ENOTDIR", "EISDIR", "EINVAL"]), "DOWNLOAD_DESTINATION_INVALID"],
  [new Set(["ENOENT"]), "DOWNLOAD_DESTINATION_MISSING"],
];

/** Names the OS cause of a failed write so the renderer can explain it. Paths never leave main. */
export function classifySaveError(error: unknown): { code: string; detail: string } {
  const errno = (error as { code?: unknown } | null)?.code;
  const syscall = (error as { syscall?: unknown } | null)?.syscall;
  const detail = [
    typeof errno === "string" ? errno : "no-errno",
    typeof syscall === "string" ? syscall : "",
  ]
    .filter(Boolean)
    .join(" ");
  if (typeof errno === "string")
    for (const [set, code] of FS_CODES) if (set.has(errno)) return { code, detail };
  return { code: "DOWNLOAD_SAVE_FAILED", detail };
}
interface Save {
  owner: number;
  destination: string;
  temporary: string;
  handle?: FileHandle;
  hash: ReturnType<typeof createHash>;
  state: SaveStatus;
  busy: boolean;
  committing: boolean;
  cancel?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  pending?: Promise<void>;
  savedIdentity?: { dev: bigint; ino: bigint; birthtimeNs: bigint };
}

/** Concurrent transfers one host will run; completed saves never count against this. */
const ACTIVE_TRANSFER_LIMIT = 16;
/** Completed actions stay valid for the session; this only bounds a pathological backlog. */
const RETAINED_SAVE_LIMIT = 256;

/** Only the native picker supplies a destination. Renderer IDs are owner-bound. */
export class DownloadSaves {
  private readonly saves = new Map<string, Save>();
  private readonly choosing = new Set<number>();
  private readonly generations = new Map<number, number>();
  private closed = false;
  constructor(
    private readonly choose: (owner: number, name: string) => Promise<string | null>,
    private readonly report: (code: string, detail: string) => void = () => undefined,
  ) {}

  async prepare(owner: number, name: string): Promise<string | null> {
    this.pruneRetained();
    if (
      this.closed ||
      this.choosing.has(owner) ||
      this.activeTransferCount() + this.choosing.size >= ACTIVE_TRANSFER_LIMIT
    )
      throw new Error("DOWNLOAD_LIMIT");
    this.choosing.add(owner);
    const generation = this.generations.get(owner);
    try {
      const safeName =
        name
          .split(/[\\/]/)
          .pop()
          ?.replace(/[<>:"|?*]/g, "_")
          .split("")
          .map((c) => (c.charCodeAt(0) < 32 ? "_" : c))
          .join("")
          .slice(0, 200) || "download";
      const destination = await this.choose(owner, safeName);
      if (!destination || this.closed || generation !== this.generations.get(owner)) return null;
      const id = randomUUID();
      const temporary = path.join(path.dirname(destination), `.amble-download-${id}.partial`);
      const save: Save = {
        owner,
        destination,
        temporary,
        hash: createHash("sha256"),
        state: { status: "saving", bytes: 0, total: 0 },
        busy: false,
        committing: false,
      };
      this.saves.set(id, save);
      this.touch(id, save);
      return id;
    } finally {
      this.choosing.delete(owner);
    }
  }

  get(owner: number, id: string) {
    const save = this.saves.get(id);
    if (!save || save.owner !== owner) throw new Error("DOWNLOAD_DENIED");
    return save;
  }
  status(owner: number, id: string) {
    return this.get(owner, id).state;
  }
  private activeTransferCount(): number {
    let active = 0;
    for (const save of this.saves.values()) if (save.state.status === "saving") active += 1;
    return active;
  }
  /** Bound retained terminal saves without retiring one a visible notice can still reach. */
  private pruneRetained(): void {
    for (const [id, save] of this.saves) {
      if (this.saves.size <= RETAINED_SAVE_LIMIT) return;
      if (save.state.status !== "saving" && !save.busy) {
        clearTimeout(save.timer);
        this.saves.delete(id);
      }
    }
  }
  private touch(id: string, save: Save) {
    clearTimeout(save.timer);
    // A completed save holds no handle and stays actionable while its notice is visible.
    // The renderer releases it on dismissal; this timer only reaps an abandoned transfer.
    if (save.state.status !== "saving") return;
    save.timer = setTimeout(() => {
      void this.cancel(save.owner, id).finally(() => this.saves.delete(id));
    }, 120_000);
    save.timer.unref?.();
  }
  async write(owner: number, id: string, offset: number, bytes: Uint8Array, legacy = false) {
    const save = this.get(owner, id);
    if (
      save.busy ||
      (save.cancel && !legacy) ||
      save.state.status !== "saving" ||
      offset !== save.state.bytes ||
      bytes.length > 192 * 1024
    )
      throw new Error("DOWNLOAD_DENIED");
    save.busy = true;
    let settled!: () => void;
    save.pending = new Promise<void>((resolve) => {
      settled = resolve;
    });
    try {
      save.handle ??= await open(save.temporary, "wx", 0o600);
      let written = 0;
      while (written < bytes.length) {
        if (save.state.status !== "saving") throw new Error("DOWNLOAD_CANCELLED");
        const result = await save.handle.write(bytes, written, bytes.length - written);
        if (!result.bytesWritten) throw new Error("DOWNLOAD_SAVE_FAILED");
        written += result.bytesWritten;
      }
      save.hash.update(bytes);
      save.state.bytes += written;
      this.touch(id, save);
    } catch (error) {
      const { code, detail } = classifySaveError(error);
      this.report(code, `write ${detail}`);
      await this.fail(save, code, detail);
      throw new Error(code, { cause: error });
    } finally {
      save.busy = false;
      if (save.state.status !== "saving") await this.cleanup(save);
      settled();
    }
  }
  async finish(owner: number, id: string, size: number, sha256: string, legacy = false) {
    const save = this.get(owner, id);
    if (save.busy || (save.cancel && !legacy) || save.state.status !== "saving")
      throw new Error("DOWNLOAD_DENIED");
    save.busy = true;
    let settled!: () => void;
    save.pending = new Promise<void>((resolve) => {
      settled = resolve;
    });
    try {
      if (size !== save.state.bytes || save.hash.digest("hex") !== sha256)
        throw new Error("DOWNLOAD_INTEGRITY_FAILED");
      save.handle ??= await open(save.temporary, "wx", 0o600);
      await save.handle.sync();
      await save.handle.close();
      save.handle = undefined;
      if (save.state.status !== "saving") throw new Error("DOWNLOAD_CANCELLED");
      save.committing = true;
      await rename(save.temporary, save.destination);
      // Record identity from the final path with the same lstat call perform() rechecks;
      // a handle stat and imprecise Number inodes differ on Windows.
      const saved = await lstat(save.destination, { bigint: true });
      save.savedIdentity = { dev: saved.dev, ino: saved.ino, birthtimeNs: saved.birthtimeNs };
      save.state = { status: "complete", bytes: size, total: size };
      this.touch(id, save);
    } catch (error) {
      const integrity = error instanceof Error && error.message === "DOWNLOAD_INTEGRITY_FAILED";
      const { code, detail } = integrity
        ? { code: "DOWNLOAD_INTEGRITY_FAILED", detail: "size or digest mismatch" }
        : classifySaveError(error);
      this.report(code, `finish ${detail}`);
      await this.fail(save, code, detail);
      throw new Error(save.state.code ?? "DOWNLOAD_CANCELLED", { cause: error });
    } finally {
      save.busy = false;
      save.committing = false;
      if (save.state.status !== "saving") await this.cleanup(save);
      settled();
    }
  }
  async cancel(owner: number, id: string) {
    const save = this.get(owner, id);
    if (save.committing || save.state.status !== "saving") return;
    save.state = { ...save.state, status: "cancelled" };
    save.cancel?.();
    if (!save.busy) await this.cleanup(save);
  }
  /** The renderer dropped a finished notice; drop its retained record. Never touches the file. */
  async release(owner: number, id: string): Promise<void> {
    const save = this.saves.get(id);
    if (!save || save.owner !== owner || save.state.status === "saving" || save.busy) return;
    clearTimeout(save.timer);
    await this.cleanup(save);
    this.saves.delete(id);
  }
  /** An opaque completed-save ID is the only renderer input to a local file action. */
  async perform(
    owner: number,
    id: string,
    action: (target: string) => Promise<void>,
  ): Promise<void> {
    const save = this.get(owner, id);
    const generation = this.generations.get(owner);
    if (this.closed || save.state.status !== "complete" || save.busy || !save.savedIdentity)
      throw new Error("DOWNLOAD_DENIED");
    const current = await lstat(save.destination, { bigint: true }).catch(() => null);
    const expected = save.savedIdentity;
    if (
      !current?.isFile() ||
      current.isSymbolicLink() ||
      current.dev !== expected.dev ||
      current.ino !== expected.ino ||
      current.birthtimeNs !== expected.birthtimeNs ||
      this.closed ||
      this.saves.get(id) !== save ||
      generation !== this.generations.get(owner)
    )
      throw new Error("DOWNLOAD_DENIED");
    await action(save.destination);
    if (this.saves.get(id) === save) this.touch(id, save);
  }
  async fail(save: Save, code: string, detail?: string) {
    if (save.state.status === "saving")
      save.state = { ...save.state, status: "error", code, ...(detail ? { detail } : {}) };
    if (!save.busy) await this.cleanup(save);
  }
  async cleanup(save: Save) {
    await save.handle?.close().catch(() => undefined);
    save.handle = undefined;
    await unlink(save.temporary).catch(() => undefined);
  }
  async forget(owner: number) {
    this.generations.set(owner, (this.generations.get(owner) ?? 0) + 1);
    for (const [id, save] of this.saves)
      if (save.owner === owner) {
        await this.cancel(owner, id);
        await save.pending;
        await this.cleanup(save);
        clearTimeout(save.timer);
        this.saves.delete(id);
      }
  }
  async close() {
    this.closed = true;
    await Promise.all(
      [...new Set([...this.saves.values()].map((s) => s.owner))].map((owner) => this.forget(owner)),
    );
  }
}
