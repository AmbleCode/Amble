import { createHash } from "node:crypto";
import { lstat } from "node:fs/promises";
import {
  NATIVE_ARTIFACT_EXPORT_LIMITS,
  type NativeArtifactExportReceipt,
} from "@getpaseo/protocol/native-artifact-export";
import type { FileDownloadCommand, FileDownloadResult } from "@getpaseo/protocol/file-download";
import {
  getDownloadableFileInfo,
  openDownloadFile,
  downloadFileRevision,
} from "../../../server/file-explorer/service.js";
import { DownloadTokenStore } from "../../../server/file-download/token-store.js";
import { DownloadTransfers } from "../../../server/file-download/index.js";
import { assertExportAuthority, fail } from "./storage.js";
import type { NativeArtifactExportAuthority } from "./types.js";

export async function inspectExportArtifact(
  root: string,
  relativePath: string,
  signal: AbortSignal,
) {
  if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*\.ipa$/u.test(relativePath))
    fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
  const info = await getDownloadableFileInfo({ root, relativePath });
  const stat = await lstat(info.absolutePath);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.nlink !== 1 ||
    info.size < 1 ||
    info.size > NATIVE_ARTIFACT_EXPORT_LIMITS.artifactBytes
  )
    fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
  const opened = await openDownloadFile({ root, relativePath });
  const hash = createHash("sha256");
  try {
    let offset = 0;
    while (offset < info.size) {
      signal.throwIfAborted();
      const bytes = Buffer.alloc(Math.min(192 * 1024, info.size - offset));
      const { bytesRead } = await opened.handle.read(bytes, 0, bytes.length, offset);
      if (bytesRead !== bytes.length) fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
      hash.update(bytes);
      offset += bytesRead;
    }
    if (
      opened.revision !== info.revision ||
      (await downloadFileRevision(opened.handle)) !== info.revision
    )
      fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
    return { ...info, sha256: hash.digest("hex") };
  } finally {
    await opened.handle.close();
  }
}
interface ArtifactTransfer {
  authority: NativeArtifactExportAuthority;
  tokens: DownloadTokenStore;
  downloads: DownloadTransfers;
  token: string;
  source: object;
  controller: AbortController;
  expiresAt: number;
}
export class NativeArtifactExportArtifactGateway {
  private readonly transfers = new Map<string, ArtifactTransfer>();
  private readonly preparing = new Set<string>();
  private closed = false;
  private readonly sources = new WeakMap<NativeArtifactExportAuthority, object>();
  private source(authority: NativeArtifactExportAuthority) {
    if (authority.source) return authority.source;
    let source = this.sources.get(authority);
    if (!source) {
      source = {};
      this.sources.set(authority, source);
    }
    return source;
  }
  async prepare(
    input: { receipt: NativeArtifactExportReceipt; root: string; path: string; revision: string },
    authority: NativeArtifactExportAuthority,
  ): Promise<string> {
    await assertExportAuthority(authority);
    if (this.closed) fail("NATIVE_EXPORT_DENIED");
    for (const [key, transfer] of this.transfers)
      if (transfer.expiresAt <= Date.now()) {
        transfer.controller.abort();
        transfer.downloads.dispose();
        this.transfers.delete(key);
      }
    const key = `${input.receipt.operationId}:${input.receipt.artifactId}`;
    this.transfers.get(key)?.controller.abort();
    this.transfers.get(key)?.downloads.dispose();
    this.transfers.delete(key);
    if (this.preparing.has(key)) fail("NATIVE_EXPORT_BUSY");
    if (this.transfers.size + this.preparing.size >= 4) fail("NATIVE_EXPORT_LIMIT");
    this.preparing.add(key);
    try {
      const info = await inspectExportArtifact(input.root, input.path, authority.signal);
      await assertExportAuthority(authority);
      if (this.closed) fail("NATIVE_EXPORT_DENIED");
      if (
        info.revision !== input.revision ||
        info.size !== input.receipt.artifact.size ||
        info.sha256 !== input.receipt.artifact.sha256
      )
        fail("NATIVE_EXPORT_ARTIFACT_CHANGED");
      const tokens = new DownloadTokenStore({ ttlMs: 60_000 });
      const controller = new AbortController();
      tokens.setIssuerAuthority(
        (principal) =>
          principal === authority.principalId &&
          authority.current() &&
          !authority.signal.aborted &&
          !controller.signal.aborted,
      );
      const token = tokens.issueToken({
        root: input.root,
        path: input.path,
        absolutePath: info.absolutePath,
        revision: info.revision,
        fileName: info.fileName,
        mimeType: "application/octet-stream",
        size: info.size,
        issuerPrincipalId: authority.principalId,
      }).token;
      this.transfers.set(key, {
        authority,
        tokens,
        downloads: new DownloadTransfers(tokens, authority.principalId),
        token,
        source: this.source(authority),
        controller,
        expiresAt: Date.now() + 60_000,
      });
      return token;
    } finally {
      this.preparing.delete(key);
    }
  }
  async request(
    operationId: string,
    artifactId: string,
    command: FileDownloadCommand,
    authority: NativeArtifactExportAuthority,
  ): Promise<FileDownloadResult> {
    const key = `${operationId}:${artifactId}`;
    const transfer = this.transfers.get(key);
    if (
      !transfer ||
      transfer.authority.principalId !== authority.principalId ||
      transfer.source !== this.source(authority)
    )
      return { status: "error", code: "DOWNLOAD_DENIED" };
    try {
      if (transfer.expiresAt <= Date.now()) throw new Error("DOWNLOAD_DENIED");
      await assertExportAuthority(authority);
      if (command.action === "open" && command.token !== transfer.token)
        return { status: "error", code: "DOWNLOAD_DENIED" };
      const result = await transfer.downloads.request(
        command,
        transfer.source,
        AbortSignal.any([authority.signal, transfer.controller.signal]),
      );
      await assertExportAuthority(authority);
      transfer.expiresAt = Date.now() + 60_000;
      if (
        command.action === "close" ||
        result.status === "error" ||
        (result.status === "chunk" && result.sha256)
      ) {
        transfer.downloads.dispose();
        this.transfers.delete(key);
      }
      return result;
    } catch {
      transfer.controller.abort();
      transfer.downloads.dispose();
      this.transfers.delete(key);
      return { status: "error", code: "DOWNLOAD_DENIED" };
    }
  }
  revokePrincipal(principalId: string) {
    for (const [key, transfer] of this.transfers)
      if (transfer.authority.principalId === principalId) {
        transfer.controller.abort();
        transfer.downloads.dispose();
        this.transfers.delete(key);
      }
  }
  dispose() {
    this.closed = true;
    for (const transfer of this.transfers.values()) {
      transfer.controller.abort();
      transfer.downloads.dispose();
    }
    this.transfers.clear();
  }
}
