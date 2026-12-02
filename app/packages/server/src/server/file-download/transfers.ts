import { createHash, randomUUID } from "node:crypto";
import type { FileHandle } from "node:fs/promises";
import {
  DOWNLOAD_CHUNK_BYTES,
  type FileDownloadCommand,
  type FileDownloadResult,
} from "@getpaseo/protocol/file-download";
import { openDownloadFile, downloadFileRevision } from "../file-explorer/service.js";
import type { DownloadTokenStore } from "./token-store.js";

interface Transfer {
  source: object;
  handle?: FileHandle;
  revision: string;
  size: number;
  media: boolean;
  offset: number;
  hash: ReturnType<typeof createHash>;
  busy: boolean;
  stopped: boolean;
  timer?: ReturnType<typeof setTimeout>;
  cleanup: () => void;
  stop: () => void;
  authorized: () => boolean;
}

/** Pull-based reads bound memory and apply disk/transport backpressure naturally. */
export class DownloadTransfers {
  private readonly transfers = new Map<string, Transfer>();
  constructor(
    private readonly tokens: DownloadTokenStore,
    private readonly principal?: string,
  ) {}

  async request(
    command: FileDownloadCommand,
    source: object,
    signal: AbortSignal,
  ): Promise<FileDownloadResult> {
    let transfer: Transfer | undefined;
    let id: string | undefined;
    try {
      signal.throwIfAborted();
      if (command.action === "open")
        return this.open(command.token, source, signal, command.media === true);
      id = command.transferId;
      const existing = this.transfers.get(id);
      if (!existing || existing.source !== source)
        return { status: "error", code: "DOWNLOAD_DENIED" };
      if (command.action === "close") {
        existing.stop();
        return { status: "closed" };
      }
      if (existing.busy) return { status: "error", code: "DOWNLOAD_LIMIT" };
      transfer = existing;
      transfer.busy = true;
      return await this.read(transfer, id, command);
    } catch (error) {
      if (transfer) transfer.stop();
      const code =
        error instanceof Error && error.message === "DOWNLOAD_CHANGED"
          ? "DOWNLOAD_CHANGED"
          : "DOWNLOAD_DENIED";
      return { status: "error", code };
    } finally {
      if (transfer) {
        transfer.busy = false;
        if (transfer.stopped) await transfer.handle?.close().catch(() => undefined);
      }
    }
  }

  private async read(
    transfer: Transfer,
    id: string,
    command: Extract<FileDownloadCommand, { action: "read" }>,
  ): Promise<FileDownloadResult> {
    this.assertActive(transfer);
    if (!transfer.media && (command.offset !== transfer.offset || command.length !== undefined))
      throw new Error("DOWNLOAD_DENIED");
    if (transfer.media && (command.length === undefined || command.offset > transfer.size))
      throw new Error("DOWNLOAD_DENIED");
    if ((await downloadFileRevision(transfer.handle!)) !== transfer.revision)
      throw new Error("DOWNLOAD_CHANGED");
    const offset = transfer.media ? command.offset : transfer.offset;
    const bytes = Buffer.alloc(
      Math.min(command.length ?? DOWNLOAD_CHUNK_BYTES, transfer.size - offset),
    );
    const { bytesRead } = await transfer.handle!.read(bytes, 0, bytes.length, offset);
    this.assertActive(transfer);
    if (
      bytesRead !== bytes.length ||
      (await downloadFileRevision(transfer.handle!)) !== transfer.revision
    )
      throw new Error("DOWNLOAD_CHANGED");
    this.assertActive(transfer);
    if (!transfer.media) {
      transfer.hash.update(bytes);
      transfer.offset += bytes.length;
    }
    const done = !transfer.media && transfer.offset === transfer.size;
    const sha256 = done ? transfer.hash.digest("hex") : undefined;
    if (done) transfer.stop();
    else this.refresh(transfer);
    return {
      status: "chunk",
      transferId: id,
      offset,
      data: bytes.toString("base64"),
      ...(sha256 ? { sha256 } : {}),
    };
  }

  private async open(
    token: string,
    source: object,
    signal: AbortSignal,
    media = false,
  ): Promise<FileDownloadResult> {
    let transfer: Transfer | undefined;
    let id: string;
    try {
      if (this.transfers.size >= 4) return { status: "error", code: "DOWNLOAD_LIMIT" };
      const entry = this.tokens.consumeToken(token);
      if (!entry?.root || !entry.revision || entry.issuerPrincipalId !== this.principal)
        return { status: "error", code: "DOWNLOAD_DENIED" };
      if (media && !/^video\/(mp4|x-m4v|quicktime|webm|ogg)$/.test(entry.mimeType))
        return { status: "error", code: "DOWNLOAD_DENIED" };
      id = randomUUID();
      const current: Transfer = {
        source,
        revision: entry.revision,
        size: entry.size,
        media,
        offset: 0,
        hash: createHash("sha256"),
        busy: true,
        stopped: false,
        cleanup: () => {},
        stop: () => {},
        authorized: () => this.tokens.issuerIsAuthorized(entry.issuerPrincipalId),
      };
      transfer = current;
      const transferId = id;
      current.stop = () => this.close(transferId, current);
      const unobserve = this.tokens.observeStream(entry.issuerPrincipalId, current.stop);
      signal.addEventListener("abort", current.stop, { once: true });
      current.cleanup = () => {
        unobserve();
        signal.removeEventListener("abort", current.stop);
      };
      this.transfers.set(id, current);
      const opened = await openDownloadFile({ root: entry.root, relativePath: entry.path });
      current.handle = opened.handle;
      this.assertActive(current);
      if (opened.revision !== entry.revision || opened.size !== entry.size)
        throw new Error("DOWNLOAD_CHANGED");
      this.refresh(current);
      return {
        status: "opened",
        transferId: id,
        fileName: entry.fileName,
        size: entry.size,
        ...(media ? { mimeType: entry.mimeType } : {}),
      };
    } catch (error) {
      transfer?.stop();
      return {
        status: "error",
        code:
          error instanceof Error && error.message === "DOWNLOAD_CHANGED"
            ? "DOWNLOAD_CHANGED"
            : "DOWNLOAD_DENIED",
      };
    } finally {
      if (transfer) {
        transfer.busy = false;
        if (transfer.stopped) await transfer.handle?.close().catch(() => undefined);
      }
    }
  }

  private assertActive(transfer: Transfer) {
    if (transfer.stopped || !transfer.authorized()) throw new Error("DOWNLOAD_DENIED");
  }
  private refresh(transfer: Transfer) {
    clearTimeout(transfer.timer);
    transfer.timer = setTimeout(transfer.stop, 60_000);
    transfer.timer.unref?.();
  }
  private close(id: string, transfer: Transfer) {
    if (transfer.stopped) return;
    transfer.stopped = true;
    clearTimeout(transfer.timer);
    transfer.cleanup();
    this.transfers.delete(id);
    if (!transfer.busy) void transfer.handle?.close().catch(() => undefined);
  }
  dispose() {
    for (const transfer of this.transfers.values()) transfer.stop();
  }
}
