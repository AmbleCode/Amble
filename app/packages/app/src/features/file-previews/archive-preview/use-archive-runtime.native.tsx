import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { WebView } from "react-native-webview";
import type { WebViewMessageEvent, WebViewNavigation } from "react-native-webview";
import { Buffer } from "buffer";
import { ArchiveError, ARCHIVE_LIMITS } from "./archive-core";
import type { ArchiveDecoderRuntime, LibarchiveMember } from "./libarchive-adapter";
import { validateNativeResult } from "./bridge-response";
import type { NativeArchiveResponse } from "./bridge-response";
import { NATIVE_ARCHIVE_DECODER_HTML } from "./native-runtime.generated";
interface Result {
  members: LibarchiveMember[];
  selected?: Uint8Array;
}
interface Generation {
  active: boolean;
  bytes: Uint8Array;
  fileName?: string;
}
interface Request {
  id: number;
  active: boolean;
  bytes: Uint8Array;
  selected?: string;
  generation: Generation;
  resolve(result: Result): void;
  reject(error: Error): void;
  timer: ReturnType<typeof setTimeout>;
}
type Settle = (expectedId: number, error?: Error, result?: Result) => void;

/** Settling requires identity even for error/termination callbacks delivered during teardown. */
export function useArchiveRuntime(bytes: Uint8Array, enabled: boolean, fileName?: string) {
  const pending = useRef<Request | null>(null),
    serial = useRef(0);
  const [request, setRequest] = useState<Request | null>(null);
  const generation = useMemo(
    () => ({ active: enabled, bytes, fileName }),
    [bytes, enabled, fileName],
  );
  const settle = useCallback<Settle>((expectedId, error, result) => {
    const active = pending.current;
    if (!active || active.id !== expectedId) return;
    active.active = false;
    clearTimeout(active.timer);
    pending.current = null;
    setRequest(null);
    if (error) active.reject(error);
    else active.resolve(result!);
  }, []);
  useEffect(() => {
    generation.active = enabled;
    return () => {
      generation.active = false;
      const active = pending.current;
      if (active?.generation === generation)
        settle(active.id, new ArchiveError("ARCHIVE_CANCELLED", "Archive preview was cancelled."));
    };
  }, [enabled, generation, settle]);
  const runtime = useMemo<ArchiveDecoderRuntime>(
    () => ({
      scan(input, selected) {
        if (!generation.active || input !== generation.bytes)
          return Promise.reject(
            new ArchiveError("ARCHIVE_CANCELLED", "Archive preview was cancelled."),
          );
        if (input.length > ARCHIVE_LIMITS.input)
          return Promise.reject(
            new ArchiveError("ARCHIVE_INPUT_LIMIT", "This archive exceeds the preview size limit."),
          );
        const old = pending.current;
        if (old)
          settle(
            old.id,
            new ArchiveError("ARCHIVE_CANCELLED", "An earlier archive preview was cancelled."),
          );
        return new Promise((resolve, reject) => {
          const id = ++serial.current;
          const timer = setTimeout(
            () =>
              settle(
                id,
                new ArchiveError("ARCHIVE_TIMEOUT", "This archive took too long to decode safely."),
              ),
            10000,
          );
          const next = {
            id,
            active: true,
            bytes: input,
            selected,
            generation,
            resolve,
            reject,
            timer,
          };
          pending.current = next;
          setRequest(next);
        });
      },
    }),
    [generation, settle],
  );
  const decoderSurface =
    enabled && request ? (
      <NativeDecoderSurface key={request.id} request={request} settle={settle} />
    ) : null;
  return { runtime, decoderSurface };
}
const source = { html: NATIVE_ARCHIVE_DECODER_HTML, baseUrl: "about:blank" };
const origins = ["about:blank"];
function allowNavigation(event: WebViewNavigation) {
  return event.url === "about:blank";
}
function NativeDecoderSurface({ request, settle }: { request: Request; settle: Settle }) {
  const view = useRef<WebView>(null);
  const onLoad = useCallback(() => {
    if (!request.active || !request.generation.active) return;
    const sendToDecoder = view.current?.postMessage.bind(view.current);
    sendToDecoder?.(
      JSON.stringify({
        id: request.id,
        bytes: Buffer.from(request.bytes).toString("base64"),
        selected: request.selected,
      }),
    );
  }, [request]);
  const onMessage = useCallback(
    (event: WebViewMessageEvent) => {
      if (!request.active || !request.generation.active) return;
      try {
        if (event.nativeEvent.data.length > 24 * 1024 * 1024) throw new Error();
        const response = JSON.parse(event.nativeEvent.data) as NativeArchiveResponse;
        if (response.id !== request.id) return;
        if (!response.ok) {
          settle(
            request.id,
            new ArchiveError(
              typeof response.code === "string" ? response.code : "ARCHIVE_RUNTIME_FAILED",
              "The archive could not be decoded safely.",
            ),
          );
          return;
        }
        settle(request.id, undefined, validateNativeResult(response, request.selected));
      } catch {
        settle(
          request.id,
          new ArchiveError(
            "ARCHIVE_BRIDGE_INVALID",
            "The archive decoder returned an invalid response.",
          ),
        );
      }
    },
    [request, settle],
  );
  const onError = useCallback(() => {
    if (request.active && request.generation.active)
      settle(
        request.id,
        new ArchiveError(
          "ARCHIVE_RUNTIME_REQUIRED",
          "The isolated archive decoder is unavailable on this device.",
        ),
      );
  }, [request, settle]);
  const onTermination = useCallback(() => {
    if (request.active && request.generation.active)
      settle(
        request.id,
        new ArchiveError("ARCHIVE_RUNTIME_FAILED", "The isolated archive decoder stopped."),
      );
  }, [request, settle]);
  return (
    <View
      pointerEvents="none"
      style={styles.hidden}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <WebView
        ref={view}
        source={source}
        originWhitelist={origins}
        javaScriptEnabled
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        mixedContentMode="never"
        domStorageEnabled={false}
        onShouldStartLoadWithRequest={allowNavigation}
        setSupportMultipleWindows={false}
        onLoadEnd={onLoad}
        onMessage={onMessage}
        onError={onError}
        onContentProcessDidTerminate={onTermination}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  hidden: { width: 1, height: 1, opacity: 0, overflow: "hidden" },
});
