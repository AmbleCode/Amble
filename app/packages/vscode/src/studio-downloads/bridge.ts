import { createHash } from "node:crypto";
import type { StudioBootTransportIdentity } from "../../../app/src/features/app-development/vscode-studio/contracts/index";
import {
  DOWNLOAD_CHANNEL,
  parseDownloadRequest,
  type DownloadRequest,
  type DownloadResponse,
  type SaveDescriptor,
} from "../../../app/src/features/app-development/vscode-studio/downloads/contracts/index";
export interface StudioNativeSave {
  write(bytes: Uint8Array): Promise<void>;
  commit(): Promise<void>;
  abort(): Promise<void>;
}
export interface StudioDownloadDependencies {
  identity: StudioBootTransportIdentity;
  isTrusted(): boolean;
  isConnected(): boolean;
  /** Actual native dialog + adjacent temporary-file producer; never accept an app path. */
  openSave(file: SaveDescriptor, signal: AbortSignal): Promise<StudioNativeSave | null>;
  postMessage(message: DownloadResponse): void;
  idleTimeoutMs?: number;
}
export function createStudioDownloadBridge(input: StudioDownloadDependencies) {
  let disposed = false;
  let sequence = 0;
  let nextSave = 0;
  const openings = new Set<AbortController>();
  interface SaveRecord {
    file: SaveDescriptor;
    sink: StudioNativeSave;
    hash: ReturnType<typeof createHash>;
    offset: number;
    busy: boolean;
    retired: boolean;
    timer?: ReturnType<typeof setTimeout>;
  }
  const saves = new Map<string, SaveRecord>();
  const reply = (
    request: DownloadRequest,
    value:
      | { kind: "ok"; saveId?: string }
      | { kind: "error"; code: Extract<DownloadResponse, { kind: "error" }>["code"] },
  ) => {
    if (!disposed)
      input.postMessage({
        ...input.identity,
        channel: DOWNLOAD_CHANNEL,
        version: 1,
        requestId: request.requestId,
        ...value,
      }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview port; not Window.postMessage.
  };
  const allowed = () => !disposed && input.isTrusted() && input.isConnected();
  const retire = async (id: string, record: SaveRecord) => {
    record.retired = true;
    clearTimeout(record.timer);
    saves.delete(id);
    await record.sink.abort();
  };
  const touch = (id: string, record: SaveRecord) => {
    clearTimeout(record.timer);
    record.timer = setTimeout(() => {
      void retire(id, record).catch(() => {});
    }, input.idleTimeoutMs ?? 30000);
  };
  const openSave = async (request: Extract<DownloadRequest, { kind: "open" }>) => {
    if (!allowed()) {
      reply(request, { kind: "error", code: "DOWNLOAD_DENIED" });
      return;
    }
    if (saves.size + openings.size >= 2) {
      reply(request, { kind: "error", code: "DOWNLOAD_LIMIT" });
      return;
    }
    const controller = new AbortController();
    openings.add(controller);
    let sink: StudioNativeSave | null = null;
    try {
      sink = await input.openSave(request.file, controller.signal);
      if (!sink) {
        reply(request, { kind: "error", code: "DOWNLOAD_CANCELLED" });
        return;
      }
      if (!allowed() || controller.signal.aborted) {
        await sink.abort();
        reply(request, { kind: "error", code: "DOWNLOAD_DENIED" });
        return;
      }
      const saveId = `save_${++nextSave}`;
      const record: SaveRecord = {
        file: { ...request.file },
        sink,
        hash: createHash("sha256"),
        offset: 0,
        busy: false,
        retired: false,
      };
      saves.set(saveId, record);
      touch(saveId, record);
      reply(request, { kind: "ok", saveId });
    } catch {
      await sink?.abort().catch(() => {});
      reply(request, { kind: "error", code: "DOWNLOAD_SAVE_FAILED" });
    } finally {
      openings.delete(controller);
    }
  };
  const writeSave = async (
    request: Extract<DownloadRequest, { kind: "write" }>,
    record: SaveRecord,
  ) => {
    if (request.offset !== record.offset || record.offset + request.bytes.length > record.file.size)
      throw new Error("integrity");
    const bytes = Uint8Array.from(request.bytes);
    await record.sink.write(bytes);
    if (!allowed() || record.retired) throw new Error("denied");
    record.hash.update(bytes);
    record.offset += bytes.length;
    touch(request.saveId, record);
  };
  const commitSave = async (
    request: Extract<DownloadRequest, { kind: "commit" }>,
    record: SaveRecord,
  ) => {
    if (
      request.size !== record.file.size ||
      record.offset !== record.file.size ||
      (record.file.sha256 && request.sha256 !== record.file.sha256) ||
      record.hash.digest("hex") !== request.sha256
    )
      throw new Error("integrity");
    if (!allowed() || record.retired) throw new Error("denied");
    await record.sink.commit();
    record.retired = true;
    clearTimeout(record.timer);
    saves.delete(request.saveId);
  };
  const failureCode = (error: unknown): Extract<DownloadResponse, { kind: "error" }>["code"] => {
    if (error instanceof Error) {
      if (error.message === "integrity") return "DOWNLOAD_INTEGRITY_FAILED";
      if (error.message === "denied") return "DOWNLOAD_DENIED";
    }
    return "DOWNLOAD_SAVE_FAILED";
  };
  const handle = async (request: DownloadRequest) => {
    if (request.kind === "open") return openSave(request);
    const record = saves.get(request.saveId);
    if (!record) {
      reply(request, { kind: "error", code: "DOWNLOAD_DENIED" });
      return;
    }
    if (request.kind === "abort") {
      try {
        await retire(request.saveId, record);
        reply(request, { kind: "ok" });
      } catch {
        reply(request, { kind: "error", code: "DOWNLOAD_SAVE_FAILED" });
      }
      return;
    }
    if (!allowed()) {
      await retire(request.saveId, record).catch(() => {});
      reply(request, { kind: "error", code: "DOWNLOAD_DENIED" });
      return;
    }
    if (record.busy) {
      reply(request, { kind: "error", code: "DOWNLOAD_LIMIT" });
      return;
    }
    record.busy = true;
    touch(request.saveId, record);
    try {
      if (request.kind === "write") await writeSave(request, record);
      else await commitSave(request, record);
      if (!record.retired || request.kind === "commit") reply(request, { kind: "ok" });
    } catch (error) {
      await retire(request.saveId, record).catch(() => {});
      reply(request, { kind: "error", code: failureCode(error) });
    } finally {
      record.busy = false;
    }
  };
  return {
    receive(raw: unknown): boolean {
      if (disposed) return false;
      let request: DownloadRequest | null;
      try {
        request = parseDownloadRequest(raw, input.identity);
      } catch {
        return false;
      }
      if (!request) return false;
      const next = Number(request.requestId.slice(8));
      if (next <= sequence) return false;
      sequence = next;
      void handle(request).catch(() =>
        reply(request!, { kind: "error", code: "DOWNLOAD_SAVE_FAILED" }),
      );
      return true;
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      for (const controller of openings) controller.abort();
      await Promise.all([...saves].map(([id, record]) => retire(id, record).catch(() => {})));
    },
  };
}
