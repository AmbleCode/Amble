import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet as NativeStyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { Buffer } from "buffer";
import { useStableEvent } from "@/hooks/use-stable-event";
import { useLiveStream, type LiveDecoder, type SimulatorLiveProps } from "./live-stream";
import { LIVE_PLAYER_PAGE } from "./live-player-page";

/** The page reports whether the system WebView can decode; until then assume it can. */
export function liveVideoSupported(): boolean {
  return true;
}

// A secure origin is what enables WebCodecs. Nothing is ever fetched from it.
const SOURCE = { html: LIVE_PLAYER_PAGE, baseUrl: "https://localhost/" };
const ORIGINS = ["https://localhost"];
const ACK_TIMEOUT_MS = 5_000;

/** Presentation only: it asks for the admitted stream and draws it. It never grants input. */
export function SimulatorLive(props: SimulatorLiveProps) {
  const web = useRef<WebView>(null);
  const waiting = useRef(new Map<number, (ok: boolean) => void>());
  const batches = useRef(0);
  const snapshots = useRef(new Map<number, (data: string | null) => void>());
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const decoder = useMemo<LiveDecoder>(
    () => ({
      push(units) {
        const batch = ++batches.current;
        const payload = units.map((unit) => ({
          ...unit,
          data: Buffer.from(unit.data).toString("base64"),
        }));
        return new Promise<void>((resolve, reject) => {
          const timer = setTimeout(() => finish(false), ACK_TIMEOUT_MS);
          const finish = (ok: boolean) => {
            clearTimeout(timer);
            waiting.current.delete(batch);
            if (ok) resolve();
            else reject(new Error("NATIVE_VIDEO_UNDECODABLE"));
          };
          waiting.current.set(batch, finish);
          web.current?.injectJavaScript(
            `window.amblePush(${batch},${JSON.stringify(payload)});true;`,
          );
        });
      },
    }),
    [],
  );
  const stopped = useStableEvent(() => {
    setVisible(false);
    props.onStopped();
  });
  const live = useLiveStream({ ...props, onStopped: stopped }, ready ? decoder : null);
  const fail = useStableEvent(() => {
    for (const finish of waiting.current.values()) finish(false);
    setReady(false);
    stopped();
  });
  const message = useStableEvent((event: WebViewMessageEvent) => {
    let value: {
      type?: string;
      batch?: number;
      width?: number;
      height?: number;
      supported?: boolean;
      id?: number;
      data?: string | null;
    };
    try {
      value = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    if (value.type === "ready") setReady(value.supported === true);
    else if (value.type === "snapshot" && value.id)
      snapshots.current.get(value.id)?.(value.data ?? null);
    else if (value.type === "done" && value.batch) waiting.current.get(value.batch)?.(true);
    else if (value.type === "picture" && value.width && value.height) {
      live.pictured();
      setVisible(true);
      props.onPicture({ width: value.width, height: value.height });
    } else if (value.type === "error") fail();
  });
  // The screenshot beneath stops updating while video plays, so a save asks the player.
  const snapshotRef = props.snapshotRef;
  useEffect(() => {
    if (!snapshotRef || !visible) return;
    const asked = snapshots.current;
    let ids = 0;
    snapshotRef.current = () => {
      const id = ++ids;
      let timer: ReturnType<typeof setTimeout>;
      const answer = new Promise<string | null>((resolve) => asked.set(id, resolve));
      const late = new Promise<null>((resolve) => {
        timer = setTimeout(resolve, ACK_TIMEOUT_MS, null);
      });
      web.current?.injectJavaScript(`window.ambleSnapshot(${id});true;`);
      return Promise.race([answer, late]).finally(() => {
        clearTimeout(timer);
        asked.delete(id);
      });
    };
    return () => {
      snapshotRef.current = null;
      for (const finish of asked.values()) finish(null);
    };
  }, [snapshotRef, visible]);
  useEffect(() => {
    const pending = waiting.current;
    return () => {
      for (const finish of pending.values()) finish(false);
    };
  }, []);
  return (
    // Touches belong to the viewer beneath, which maps them onto the simulator.
    <View
      pointerEvents="none"
      style={[NativeStyleSheet.absoluteFill, !visible && styles.hidden]}
      testID="simulator-live"
    >
      <WebView
        ref={web}
        source={SOURCE}
        originWhitelist={ORIGINS}
        onMessage={message}
        onError={fail}
        onContentProcessDidTerminate={fail}
        onRenderProcessGone={fail}
        javaScriptEnabled
        scrollEnabled={false}
        setSupportMultipleWindows={false}
        allowFileAccess={false}
        incognito
        style={styles.web}
        accessibilityLabel="Simulator app video"
      />
    </View>
  );
}

const styles = NativeStyleSheet.create({
  hidden: { opacity: 0 },
  web: { flex: 1, backgroundColor: "transparent" },
});
