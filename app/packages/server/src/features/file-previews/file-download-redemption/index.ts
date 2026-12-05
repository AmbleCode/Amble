import type { ReadStream } from "node:fs";
import type { open as openFile } from "node:fs/promises";
import type { Request, Response } from "express";
import type {
  DownloadTokenEntry,
  DownloadTokenStore,
} from "../../../server/file-download/token-store.js";
import type { HttpWorkReservation } from "../../../server/http-resource-budget.js";
import type {
  downloadFileRevision,
  openDownloadFile,
} from "../../../server/file-explorer/service.js";

export interface FileDownloadRedemptionDeps {
  downloadTokenStore: Pick<
    DownloadTokenStore,
    "consumeToken" | "observeStream" | "issuerIsAuthorized"
  >;
  open: typeof openFile;
  /** Open flags for an unscoped (trusted internal) bearer token; scoped tokens re-resolve instead. */
  openFlags: number;
  openDownloadFile: typeof openDownloadFile;
  downloadFileRevision: typeof downloadFileRevision;
  formatAttachmentContentDisposition(fileName: string): string;
  logger: { error(context: { err: unknown }, message: string): void };
}

/**
 * HTTP redemption of a one-use download token. A scoped token (root, revision, size) is re-resolved
 * through the file-explorer gateway at redemption and bound to its issued revision and size, so an
 * ancestor junction replaced after issuance, a same-size replacement or a size mismatch is refused
 * (404). Revocation of the issuer is latched through `observeStream` and re-checked after every
 * await and before the first byte, so a revoked issuer is indistinguishable from an expired token
 * and an active stream is stopped. Unscoped trusted-internal tokens keep their bearer behavior.
 */
export function createFileDownloadHandler(deps: FileDownloadRedemptionDeps) {
  return async function handleFileDownload(
    req: Pick<Request, "query">,
    res: Response,
    reservation: Pick<HttpWorkReservation, "closed" | "responseClosed">,
  ): Promise<void> {
    const token =
      typeof req.query.token === "string" && req.query.token.trim().length > 0
        ? req.query.token.trim()
        : null;

    if (!token) {
      res.status(400).json({ error: "Missing download token" });
      return;
    }

    const entry: DownloadTokenEntry | null = deps.downloadTokenStore.consumeToken(token);
    if (!entry) {
      res.status(403).json({ error: "Invalid or expired token" });
      return;
    }

    // Observe revocation before any await, so a revoke that lands during the open
    // is seen rather than missed.
    let stream: ReadStream | null = null;
    // Latched, because a revocation event is itself authority: the callback runs
    // from the pairing store's `finally`, so it fires even when the store write
    // failed and the live authority still reports the principal as authorized.
    let retired = false;
    // Every denial is the existing opaque body, so a revoked issuer is
    // indistinguishable from an expired token.
    const deny = () => {
      if (res.writableEnded) return;
      if (!res.headersSent) res.status(403).json({ error: "Invalid or expired token" });
      else res.end();
    };
    const stop = () => {
      retired = true;
      stream?.destroy();
      // Destroying the readable only unpipes; the response itself must also be
      // terminated, or the client waits forever and the reservation cannot settle.
      if (res.headersSent) res.destroy();
      else deny();
    };
    const releaseObservation = deps.downloadTokenStore.observeStream(entry.issuerPrincipalId, stop);
    const issuerLostAccess = () =>
      retired || !deps.downloadTokenStore.issuerIsAuthorized(entry.issuerPrincipalId);

    const openTokenFile = async () => {
      // Trusted legacy/internal bearer issuance predates scoped metadata.
      if (entry.root === undefined)
        return { handle: await deps.open(entry.absolutePath, deps.openFlags), scoped: undefined };
      // Re-resolve through the gateway; replacing an ancestor junction can
      // retarget an absolute path after this capability was issued.
      const scoped = await deps.openDownloadFile({ root: entry.root, relativePath: entry.path });
      return { handle: scoped.handle, scoped };
    };
    const matchesIssuedFile = (
      scoped: Awaited<ReturnType<typeof openDownloadFile>> | undefined,
      revision: string | undefined,
      size: number,
    ) =>
      !scoped ||
      (!!entry.revision &&
        scoped.revision === entry.revision &&
        revision === entry.revision &&
        scoped.size === entry.size &&
        size === entry.size);

    let fileHandle: Awaited<ReturnType<typeof openFile>> | null = null;
    try {
      const opened = await openTokenFile();
      fileHandle = opened.handle;
      if (reservation.closed) return;
      const fileStats = await fileHandle.stat();
      if (reservation.closed) return;
      const currentRevision = opened.scoped
        ? await deps.downloadFileRevision(fileHandle)
        : undefined;
      if (reservation.closed) return;
      // Re-checked after every await: consumption happened before them.
      if (issuerLostAccess()) {
        deny();
        return;
      }
      if (!matchesIssuedFile(opened.scoped, currentRevision, fileStats.size)) {
        res.status(404).json({ error: "File not found" });
        return;
      }
      if (res.destroyed) {
        return;
      }
      if (!fileStats.isFile()) {
        res.status(404).json({ error: "File not found" });
        return;
      }

      res.setHeader("Content-Type", entry.mimeType);
      res.setHeader("Content-Disposition", deps.formatAttachmentContentDisposition(entry.fileName));
      res.setHeader("Content-Length", fileStats.size.toString());

      stream = fileHandle.createReadStream();
      fileHandle = null;
      const activeStream = stream;
      res.once("close", () => activeStream.destroy());
      stream.on("error", (err) => {
        deps.logger.error({ err }, "Failed to stream download");
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to read file" });
        } else {
          res.end();
        }
      });
      // Keep the reservation until the actual file stream closes, including a
      // disconnected response or a disconnect while open/stat was pending.
      const streamClosed = new Promise<void>((resolve) => activeStream.once("close", resolve));
      void reservation.responseClosed.then(() => activeStream.destroy());
      // Last check before any byte leaves the host. A revocation that landed during the
      // awaits above is latched in `retired` and lands here.
      if (issuerLostAccess()) {
        activeStream.destroy();
        deny();
        return;
      }
      if (reservation.closed) activeStream.destroy();
      else activeStream.pipe(res);
      await streamClosed;
    } catch (err) {
      deps.logger.error({ err }, "Failed to download file");
      if (!res.headersSent) {
        res.status(404).json({ error: "File not found" });
      }
    } finally {
      // Deregistered on every exit path, so a finished stream leaves no bound state.
      releaseObservation();
      await fileHandle?.close().catch(() => undefined);
    }
  };
}
