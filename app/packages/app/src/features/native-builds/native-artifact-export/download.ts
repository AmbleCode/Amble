import {
  NativeArtifactExportReceiptSchema,
  type NativeArtifactExportAction,
  type NativeArtifactExportResult,
  type NativeArtifactExportReceipt,
} from "@getpaseo/protocol/native-artifact-export";
import { transferDownload, type DownloadSink } from "@/features/file-previews/file-downloads";

export interface NativeArtifactExportUiClient {
  request(input: {
    workspaceId: string;
    action: NativeArtifactExportAction;
  }): Promise<NativeArtifactExportResult>;
}
export interface NativeArtifactSaveResult {
  status: "saved" | "handed-off";
  saveId?: string;
}
export interface NativeArtifactSaveDestination {
  sink: DownloadSink;
  saveId?: string;
  completion: NativeArtifactSaveResult["status"];
}
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error("DOWNLOAD_CANCELLED"));
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    void promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        if (signal.aborted) abort();
        else resolve(value);
        return undefined;
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}
export async function downloadNativeArtifact(input: {
  client: NativeArtifactExportUiClient;
  workspaceId: string;
  receipt: NativeArtifactExportReceipt;
  signal: AbortSignal;
  prepare(fileName: string, size: number): Promise<NativeArtifactSaveDestination>;
  progress(received: number, total: number): void;
}): Promise<NativeArtifactSaveResult> {
  const receipt = NativeArtifactExportReceiptSchema.parse(input.receipt);
  if (receipt.scope.target.workspaceId !== input.workspaceId)
    throw new Error("NATIVE_EXPORT_INVALID");
  let destination: NativeArtifactSaveDestination | undefined;
  // Invoke synchronously from the click before network awaits, preserving Save-dialog authority.
  const preparation = input
    .prepare(receipt.artifact.fileName, receipt.artifact.size)
    .then(async (value) => {
      if (input.signal.aborted) {
        await value.sink.abort();
        throw new Error("DOWNLOAD_CANCELLED");
      }
      return value;
    });
  try {
    destination = await abortable(preparation, input.signal);
    const response = await abortable(
      input.client.request({
        workspaceId: input.workspaceId,
        action: {
          kind: "prepare-download",
          operationId: receipt.operationId,
          artifactId: receipt.artifactId,
        },
      }),
      input.signal,
    );
    if (
      response.kind !== "download-ready" ||
      response.operationId !== receipt.operationId ||
      response.artifactId !== receipt.artifactId
    )
      throw new Error("NATIVE_EXPORT_INVALID");
    const sink = destination.sink;
    await transferDownload({
      client: {
        supportsFileDownloads: () => true,
        async fileDownload(command) {
          const result = await input.client.request({
            workspaceId: input.workspaceId,
            action: {
              kind: "download",
              operationId: receipt.operationId,
              artifactId: receipt.artifactId,
              command,
            },
          });
          if (
            result.kind !== "download" ||
            result.operationId !== receipt.operationId ||
            result.artifactId !== receipt.artifactId
          )
            throw new Error("NATIVE_EXPORT_INVALID");
          return result.result;
        },
      },
      token: response.token,
      signal: input.signal,
      progress: input.progress,
      async prepare(size, name) {
        if (size !== receipt.artifact.size || name !== receipt.artifact.fileName)
          throw new Error("DOWNLOAD_INTEGRITY_FAILED");
        return {
          write: (bytes, offset) => sink.write(bytes, offset),
          abort: () => sink.abort(),
          async finish(receivedSize, digest) {
            if (receivedSize !== receipt.artifact.size || digest !== receipt.artifact.sha256)
              throw new Error("DOWNLOAD_INTEGRITY_FAILED");
            input.signal.throwIfAborted();
            await sink.finish(receivedSize, digest);
          },
        };
      },
    });
    return {
      status: destination.completion,
      ...(destination.saveId ? { saveId: destination.saveId } : {}),
    };
  } catch (error) {
    await destination?.sink.abort().catch(() => undefined);
    throw error;
  }
}
