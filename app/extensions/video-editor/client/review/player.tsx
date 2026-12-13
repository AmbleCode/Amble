import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import type { ExportOutput } from "../../shared/editor";
import { base64ToBytes, browserWindow, type DomVideo } from "../dom";
import { errorCode, friendlyError } from "../format";
import { useVideoEditorRpc } from "../rpc";
import type { EditorApi } from "../state";
import { useEditorTheme, useStyles } from "../theme";

export interface PlayerHandle {
  /** The moment on screen, in seconds. */
  time(): number;
  seek(time: number): void;
}

/** The exported file itself, as rendered: what gets approved is what plays here. */
export function VersionPlayer({
  api,
  output,
  handle,
}: {
  api: EditorApi;
  output: ExportOutput;
  handle: { current: PlayerHandle | null };
}) {
  const styles = useStyles(useEditorTheme());
  const { readChunk } = useVideoEditorRpc();
  const host = useRef<View>(null);
  const [status, setStatus] = useState<string | null>("Loading this version…");
  const read = useRef({ readChunk, scope: api.scope });
  read.current = { readChunk, scope: api.scope };

  useEffect(() => {
    const browser = browserWindow();
    if (!browser) {
      setStatus("Playback runs in Amble desktop or a browser.");
      return;
    }
    let stopped = false;
    let url: string | null = null;
    const video: DomVideo = browser.document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "auto";
    Object.assign(video.style, { width: "100%", maxHeight: "320px", background: "#000" });
    handle.current = {
      time: () => video.currentTime,
      seek: (time) => {
        video.pause();
        video.currentTime = time;
      },
    };
    setStatus("Loading this version…");
    void (async () => {
      const chunks: ArrayBuffer[] = [];
      let offset = 0;
      for (;;) {
        const chunk = await read.current.readChunk({
          ...read.current.scope,
          key: output.key,
          offset,
          length: 768 * 1024,
        });
        if (stopped) return;
        if (chunk.length > 0)
          chunks.push(base64ToBytes(chunk.data, browser).slice().buffer as ArrayBuffer);
        offset += chunk.length;
        if (chunk.eof) break;
      }
      url = browser.URL.createObjectURL(new browser.Blob(chunks, { type: output.mime }));
      video.src = url;
      (host.current as unknown as { appendChild(node: unknown): void } | null)?.appendChild(video);
      setStatus(null);
    })().catch((failure) => {
      if (!stopped) setStatus(friendlyError(errorCode(failure)));
    });
    return () => {
      stopped = true;
      handle.current = null;
      video.pause();
      video.remove();
      if (url) browser.URL.revokeObjectURL(url);
    };
  }, [handle, output.key, output.mime]);

  return (
    <View style={{ gap: 4 }}>
      <View ref={host} accessibilityLabel="Version player" />
      {status ? <Text style={styles.muted}>{status}</Text> : null}
    </View>
  );
}
