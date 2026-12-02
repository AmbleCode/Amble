import { NativeModule, requireOptionalNativeModule } from "expo-modules-core";
import * as Crypto from "expo-crypto";
import { Buffer } from "buffer";
import { VIDEO_PLAYBACK_DIAGNOSTIC_CODES as VIDEO } from "@getpaseo/protocol/errors";
import { serveVideoStream } from "./stream-http";
import type { VideoStreamSource } from "./stream-source";

interface MediaEvent {
  id: string;
  streamId: string;
  request?: string;
  closed?: boolean;
}
declare class MediaNative extends NativeModule<{ onFileMediaEvent: (event: MediaEvent) => void }> {
  fileMediaOpen?(id: string): Promise<string>;
  fileMediaWrite(id: string, streamId: string, bytes: string): Promise<void>;
  fileMediaCloseStream(id: string, streamId: string): void;
  fileMediaClose(id: string): void;
}

export async function exposeVideoStream(source: VideoStreamSource, signal: AbortSignal) {
  const native = requireOptionalNativeModule<MediaNative>("AmbleClientPreview");
  if (!native?.fileMediaOpen) throw new Error(VIDEO.CLIENT_UPDATE_REQUIRED);
  const id = Crypto.randomUUID();
  let uri = "";
  let closed = false;
  const streams = new Set<string>();
  const subscription = native.addListener("onFileMediaEvent", (event) => {
    if (event.id !== id || closed || signal.aborted) return;
    if (event.closed) {
      streams.delete(event.streamId);
      return;
    }
    if (!event.request || !uri || streams.has(event.streamId)) return;
    streams.add(event.streamId);
    void serveVideoStream({
      request: Buffer.from(event.request, "base64").toString("utf8"),
      uri,
      source,
      active: () => !closed && !signal.aborted && streams.has(event.streamId),
      write: (bytes) =>
        native.fileMediaWrite(id, event.streamId, Buffer.from(bytes).toString("base64")),
    })
      .catch(() => {})
      .finally(() => {
        streams.delete(event.streamId);
        native.fileMediaCloseStream(id, event.streamId);
      });
  });
  const close = () => {
    if (closed) return;
    closed = true;
    subscription.remove();
    streams.clear();
    native.fileMediaClose(id);
  };
  try {
    uri = await native.fileMediaOpen(id);
    if (signal.aborted) {
      close();
      throw new Error("DOWNLOAD_CANCELLED");
    }
    return { uri, close };
  } catch (error) {
    close();
    throw error;
  }
}
