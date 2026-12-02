import { getDesktopHost } from "@/desktop/host";
import { VIDEO_PLAYBACK_DIAGNOSTIC_CODES as VIDEO } from "@getpaseo/protocol/errors";
import { fileMediaResponse } from "@getpaseo/protocol/file-media";
import type { VideoStreamSource } from "./stream-source";

export async function exposeVideoStream(
  source: VideoStreamSource,
  signal: AbortSignal,
): Promise<{ uri: string; close(): void }> {
  const desktop = getDesktopHost();
  if (desktop && (!desktop.fileMedia || !desktop.onFileMediaRead))
    throw new Error(VIDEO.CLIENT_UPDATE_REQUIRED);
  if (desktop?.fileMedia && desktop.onFileMediaRead) {
    let id = "";
    const stop = desktop.onFileMediaRead((event) => {
      if (event.id !== id || signal.aborted) return;
      void source
        .read(event.offset, event.length)
        .then(
          (bytes) => desktop.fileMedia!({ action: "reply", id, requestId: event.requestId, bytes }),
          () =>
            desktop.fileMedia!({ action: "reply", id, requestId: event.requestId, bytes: null }),
        )
        .catch(() => {});
    });
    try {
      const opened = (await desktop.fileMedia({
        action: "open",
        size: source.size,
        mimeType: source.mimeType,
      })) as { id: string; uri: string };
      id = opened.id;
      const close = () => {
        stop();
        void desktop.fileMedia!({ action: "close", id }).catch(() => {});
      };
      if (signal.aborted) {
        close();
        signal.throwIfAborted();
      }
      return { uri: opened.uri, close };
    } catch (error) {
      stop();
      throw error;
    }
  }
  if (!window.isSecureContext || !navigator.serviceWorker)
    throw new Error(VIDEO.BROWSER_UNAVAILABLE);
  const registration = await navigator.serviceWorker.register("/amble-media-worker.js", {
    scope: "/__lyre/media/",
  });
  const worker = registration.active ?? registration.installing ?? registration.waiting;
  if (!worker) throw new Error(VIDEO.BROWSER_UNAVAILABLE);
  if (worker.state !== "activated")
    await new Promise<void>((resolve, reject) => {
      const change = () => {
        if (worker.state === "activated" || worker.state === "redundant" || signal.aborted) {
          worker.removeEventListener("statechange", change);
          signal.removeEventListener("abort", change);
          if (worker.state === "activated" && !signal.aborted) {
            resolve();
            return;
          }
          reject(new Error(VIDEO.BROWSER_UNAVAILABLE));
        }
      };
      worker.addEventListener("statechange", change);
      signal.addEventListener("abort", change, { once: true });
      change();
    });
  signal.throwIfAborted();
  const key = crypto.randomUUID();
  const ports = new Set<MessagePort>();
  const listener = (event: MessageEvent) => {
    if (
      event.data?.type !== "amble-media-request" ||
      event.data.key !== key ||
      !event.ports[0] ||
      event.source !== registration.active
    )
      return;
    const port = event.ports[0];
    ports.add(port);
    const head = fileMediaResponse(source.size, event.data.range ?? null);
    port.postMessage({ ...head, size: source.size, mimeType: source.mimeType });
    let offset = head.start;
    let remaining = head.length;
    port.addEventListener("message", (message) => {
      if (message.data?.close || signal.aborted || remaining <= 0) {
        port.close();
        ports.delete(port);
        return;
      }
      const length = Math.min(remaining, 192 * 1024);
      void source.read(offset, length).then(
        (bytes) => {
          if (signal.aborted) return;
          offset += bytes.length;
          remaining -= bytes.length;
          port.postMessage({ bytes });
          return;
        },
        () => {
          port.postMessage({ error: true });
          port.close();
          ports.delete(port);
        },
      );
    });
    port.start();
  };
  navigator.serviceWorker.addEventListener("message", listener);
  const close = () => {
    navigator.serviceWorker.removeEventListener("message", listener);
    for (const port of ports) {
      port.postMessage({ error: true });
      port.close();
    }
    ports.clear();
  };
  try {
    const channel = new MessageChannel();
    const owner = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(new Error(VIDEO.BROWSER_UNAVAILABLE));
      }, 10_000);
      channel.port1.addEventListener(
        "message",
        (event) => {
          clearTimeout(timer);
          channel.port1.close();
          resolve(event.data.owner);
        },
        { once: true },
      );
      channel.port1.start();
      worker.postMessage({ type: "amble-media-hello" }, [channel.port2]);
    });
    signal.throwIfAborted();
    return {
      uri: `${location.origin}/__lyre/media/player/${key}?owner=${encodeURIComponent(owner)}`,
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}
