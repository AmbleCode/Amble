import {
  prepareDesktopDownload,
  getPlatformDownloadSavePort,
} from "@/features/file-previews/file-downloads";
import {
  downloadNativeArtifact,
  type NativeArtifactSaveDestination,
  type NativeArtifactExportUiClient,
} from "./download";
import {
  createNativeArtifactExportModel,
  type NativeArtifactExportInput,
  type NativeArtifactExportModelOptions,
} from "./model";

/** Primary supplies the selected runtime/desktop bridge; this adapter never chooses a host. */
export function createRuntimeNativeArtifactExportModel(options: {
  input: NativeArtifactExportInput;
  connection(): { identity: string; client: NativeArtifactExportUiClient } | null;
  desktopSave?: (request: unknown) => Promise<unknown>;
  beforeEffect?: NativeArtifactExportModelOptions["beforeEffect"];
}) {
  return createNativeArtifactExportModel({
    input: options.input,
    connection: options.connection,
    beforeEffect: options.beforeEffect,
    async download(input) {
      const peer = options.connection();
      if (!peer) throw new Error("NATIVE_EXPORT_UNAVAILABLE");
      return downloadNativeArtifact({
        client: {
          async request(request) {
            if (options.connection()?.identity !== peer.identity)
              throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
            const result = await peer.client.request(request);
            if (options.connection()?.identity !== peer.identity)
              throw new Error("NATIVE_EXPORT_TARGET_CHANGED");
            return result;
          },
        },
        workspaceId: input.receipt.scope.target.workspaceId,
        receipt: input.receipt,
        signal: input.signal,
        progress: input.progress,
        async prepare(name, size): Promise<NativeArtifactSaveDestination> {
          if (options.desktopSave) {
            const destination = await prepareDesktopDownload(options.desktopSave, name);
            return { sink: destination.sink, saveId: destination.id, completion: "saved" };
          }
          const port = getPlatformDownloadSavePort();
          if (port) return { sink: await port.prepare(size, name), completion: "saved" };
          throw new Error("DOWNLOAD_CLIENT_UPDATE_REQUIRED");
        },
      });
    },
  });
}
