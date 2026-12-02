import {
  NativeArtifactExportRequestSchema,
  type NativeArtifactExportResponse,
} from "@getpaseo/protocol/native-artifact-export";
import type { NativeArtifactExportAuthority } from "./types.js";
import type { NativeArtifactExportService } from "./service.js";
import { assertExportAuthority } from "./storage.js";

export function createNativeArtifactExportSession(options: {
  service: NativeArtifactExportService;
  authority(workspaceId: string): Promise<NativeArtifactExportAuthority | null>;
  emit(message: NativeArtifactExportResponse): void;
}) {
  const lifetime = new AbortController();
  const source = {};
  const tasks = new Set<Promise<void>>();
  const handle = async (message: unknown) => {
    // The composition gate authorizes before parsing; this adapter independently checks
    // original authority before dispatch and again after every awaited result.
    const parsed = NativeArtifactExportRequestSchema.safeParse(message);
    if (!parsed.success) return;
    const request = parsed.data;
    const original = await options.authority(request.workspaceId);
    let result: NativeArtifactExportResponse["payload"]["result"] = {
      kind: "failed",
      code: "NATIVE_EXPORT_DENIED",
    };
    if (original) {
      const authority = {
        ...original,
        signal: AbortSignal.any([original.signal, lifetime.signal]),
        source: original.source ?? source,
      };
      try {
        await assertExportAuthority(authority);
        result = await options.service.request(request, authority);
        await assertExportAuthority(authority);
      } catch {
        result = { kind: "failed", code: "NATIVE_EXPORT_DENIED" };
      }
    }
    if (!lifetime.signal.aborted)
      options.emit({
        type: "native.artifact.export.response",
        payload: { requestId: request.requestId, workspaceId: request.workspaceId, result },
      });
  };
  return {
    dispatch(message: unknown) {
      if (
        !message ||
        typeof message !== "object" ||
        !("type" in message) ||
        message.type !== "native.artifact.export.request"
      )
        return undefined;
      const task = handle(message);
      tasks.add(task);
      void task.finally(() => tasks.delete(task));
      return task;
    },
    revoke() {
      lifetime.abort();
    },
    async dispose() {
      lifetime.abort();
      await Promise.allSettled(tasks);
      await options.service.dispose();
    },
  };
}
