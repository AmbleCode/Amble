import { BrowserWindow, dialog, ipcMain, net, shell, type IpcMainInvokeEvent } from "electron";
import { createHash } from "node:crypto";
import log from "electron-log/main";
import { z } from "zod";
import { DownloadSaves, classifySaveError } from "./saves.js";

/** Codes that explain a failure and are safe to show; anything else stays DOWNLOAD_SAVE_FAILED. */
const PASSTHROUGH_CODES = new Set([
  "DOWNLOAD_LIMIT",
  "DOWNLOAD_INTEGRITY_FAILED",
  "DOWNLOAD_DISK_FULL",
  "DOWNLOAD_DESTINATION_DENIED",
  "DOWNLOAD_DESTINATION_BUSY",
  "DOWNLOAD_DESTINATION_INVALID",
  "DOWNLOAD_DESTINATION_MISSING",
]);

function reportDownloadFailure(code: string, detail: string): void {
  // Codes and OS error names only: no file contents, tokens, URLs or paths.
  log.warn(`[desktop] ${code}: ${detail}`);
}

const id = z.string().uuid();
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("prepare"), fileName: z.string().min(1).max(1024) }),
  z.object({
    action: z.literal("write"),
    id,
    offset: z.number().int().nonnegative().safe(),
    bytes: z.instanceof(Uint8Array).refine((b) => b.length <= 192 * 1024),
  }),
  z.object({
    action: z.literal("finish"),
    id,
    size: z.number().int().nonnegative().safe(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({ action: z.literal("cancel"), id }),
  z.object({ action: z.literal("release"), id }),
  z.object({ action: z.literal("status"), id }),
  z.object({
    action: z.literal("legacy"),
    id,
    url: z.string().max(4096),
    authorization: z.string().max(2048).nullable(),
  }),
]);

const fileAction = z.object({ action: z.enum(["open", "reveal"]), id }).strict();

export function registerFileDownloadIpc(trusted: (event: IpcMainInvokeEvent) => boolean) {
  const saves = new DownloadSaves(async (owner, fileName) => {
    const window = BrowserWindow.getAllWindows().find((w) => w.webContents.id === owner);
    if (!window) throw new Error("DOWNLOAD_DENIED");
    const result = await dialog.showSaveDialog(window, {
      title: "Save download",
      defaultPath: fileName,
    });
    return result.canceled ? null : (result.filePath ?? null);
  }, reportDownloadFailure);
  const observed = new Set<number>();
  ipcMain.handle("amble:file-download", async (event, input: unknown) => {
    // Authentication precedes parsing and any native dialog or disk operation.
    if (!trusted(event)) throw new Error("DOWNLOAD_DENIED");
    const parsed = command.safeParse(input);
    if (!parsed.success) throw new Error("DOWNLOAD_INVALID_REQUEST");
    const request = parsed.data;
    const owner = event.sender.id;
    if (!observed.has(owner)) {
      observed.add(owner);
      event.sender.once("destroyed", () => {
        void saves.forget(owner);
        observed.delete(owner);
      });
      event.sender.on("did-start-navigation", (_e, _url, inPlace, mainFrame) => {
        if (mainFrame && !inPlace) void saves.forget(owner);
      });
    }
    try {
      switch (request.action) {
        case "prepare":
          return await saves.prepare(owner, request.fileName);
        case "write":
          await saves.write(owner, request.id, request.offset, request.bytes);
          return;
        case "finish":
          await saves.finish(owner, request.id, request.size, request.sha256);
          return;
        case "cancel":
          await saves.cancel(owner, request.id);
          return;
        case "release":
          await saves.release(owner, request.id);
          return;
        case "status":
          return saves.status(owner, request.id);
        case "legacy": {
          const url = validateDownloadUrl(request.url, request.authorization);
          const save = saves.get(owner, request.id);
          if (save.state.status !== "saving" || save.state.bytes || save.cancel || save.busy)
            throw new Error("DOWNLOAD_DENIED");
          const controller = new AbortController();
          save.cancel = () => controller.abort();
          // The main-process request does not navigate the protected renderer.
          void (async () => {
            const hash = createHash("sha256");
            let timedOut = false;
            const arm = () =>
              setTimeout(() => {
                timedOut = true;
                controller.abort();
              }, 30_000);
            let timer = arm();
            try {
              const response = await net.fetch(url.toString(), {
                redirect: "error",
                signal: controller.signal,
                headers: request.authorization ? { Authorization: request.authorization } : {},
              });
              if (response.status !== 200 || !response.body)
                throw new LegacyHttpError(`HTTP ${response.status}`);
              const length = response.headers.get("content-length");
              const total = length === null ? NaN : Number(length);
              if (!Number.isSafeInteger(total) || total < 0)
                throw new LegacyHttpError("missing or invalid content-length");
              save.state.total = total;
              const reader = response.body.getReader();
              for (;;) {
                clearTimeout(timer);
                timer = arm();
                const { done, value } = await reader.read();
                if (done) break;
                controller.signal.throwIfAborted();
                if (save.state.bytes + value.length > total)
                  throw new Error("DOWNLOAD_INTEGRITY_FAILED");
                for (let offset = 0; offset < value.length; offset += 192 * 1024) {
                  const bytes = value.subarray(offset, offset + 192 * 1024);
                  // The legacy reader alone owns writes until its final commit.
                  await saves.write(owner, request.id, save.state.bytes, bytes, true);
                  hash.update(bytes);
                }
              }
              controller.signal.throwIfAborted();
              await saves.finish(owner, request.id, total, hash.digest("hex"), true);
            } catch (error) {
              controller.abort();
              const cause = legacyFailure(error, timedOut);
              reportDownloadFailure(cause.code, `legacy ${cause.detail}`);
              await saves.fail(save, cause.code, cause.detail);
            } finally {
              clearTimeout(timer);
              await saves.cleanup(save);
            }
          })();
          return;
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const code = PASSTHROUGH_CODES.has(message) ? message : "DOWNLOAD_SAVE_FAILED";
      if (code === "DOWNLOAD_SAVE_FAILED")
        reportDownloadFailure(
          code,
          `${request.action} ${classifySaveError(error).detail} ${message.slice(0, 40)}`,
        );
      throw new Error(code, { cause: error });
    }
  });
  ipcMain.handle("amble:file-download-action", async (event, input: unknown) => {
    if (!trusted(event)) throw new Error("DOWNLOAD_DENIED");
    const parsed = fileAction.safeParse(input);
    if (!parsed.success) throw new Error("DOWNLOAD_INVALID_REQUEST");
    const request = parsed.data;
    try {
      await saves.perform(event.sender.id, request.id, async (target) => {
        if (request.action === "open") {
          if (await shell.openPath(target)) throw new Error("DOWNLOAD_OPEN_FAILED");
        } else shell.showItemInFolder(target);
      });
    } catch {
      throw new Error(
        request.action === "open" ? "DOWNLOAD_OPEN_FAILED" : "DOWNLOAD_REVEAL_FAILED",
      );
    }
  });
  return async () => {
    ipcMain.removeHandler("amble:file-download");
    ipcMain.removeHandler("amble:file-download-action");
    await saves.close();
  };
}

function validateDownloadUrl(address: string, authorization: string | null): URL {
  const url = new URL(address);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.pathname !== "/api/files/download" ||
    !url.searchParams.get("token") ||
    url.username ||
    url.password ||
    /[\r\n]/.test(authorization ?? "")
  )
    throw new Error("DOWNLOAD_DENIED");
  return url;
}

class LegacyHttpError extends Error {}

/** A direct-download failure mapped to the cause the person can act on. */
function legacyFailure(error: unknown, timedOut: boolean): { code: string; detail: string } {
  if (timedOut) return { code: "DOWNLOAD_TIMEOUT", detail: "no data for 30s" };
  if (error instanceof LegacyHttpError)
    return { code: "DOWNLOAD_HTTP_FAILED", detail: error.message };
  const message = error instanceof Error ? error.message : "";
  // saves.write/finish already named the disk cause; keep it rather than blaming the network.
  if (PASSTHROUGH_CODES.has(message) || message === "DOWNLOAD_SAVE_FAILED")
    return { code: message, detail: "save" };
  if (message === "DOWNLOAD_CANCELLED")
    return { code: "DOWNLOAD_HTTP_FAILED", detail: "cancelled" };
  if (error instanceof TypeError) return { code: "DOWNLOAD_NETWORK", detail: "fetch failed" };
  return { code: "DOWNLOAD_HTTP_FAILED", detail: classifySaveError(error).detail };
}
