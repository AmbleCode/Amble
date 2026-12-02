import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { WebView } from "react-native-webview";
import { layoutHtml } from "./markup";
import { allowLocalLayoutDocument } from "./native-document";
import {
  readViewportEvent,
  sameViewport,
  VIEWPORT_LIMITS,
  type ViewportSnapshot,
  type ViewportSurfaceProps,
} from "./viewport-state";

const origins = ["*"];
export interface NativeViewportSurfaceProps extends ViewportSurfaceProps {
  /** Office's Root-generated, exact-hash local engine document. Other readers supply only body. */
  buildDocument?(sourceId: string, viewport: ViewportSurfaceProps["viewport"]): string;
  onDocumentMessage?(message: unknown): void;
}
export function ViewportSurface(props: NativeViewportSurfaceProps) {
  const { body, width, enabled, buildDocument } = props;
  const view = useRef<WebView>(null);
  const latest = useRef(props);
  latest.current = props;
  const [identity, setIdentity] = useState({
    id: props.sourceId,
    enabled: props.enabled,
    epoch: 0,
  });
  if (identity.id !== props.sourceId || (props.enabled && !identity.enabled))
    setIdentity({ id: props.sourceId, enabled: props.enabled, epoch: identity.epoch + 1 });
  else if (identity.enabled !== props.enabled) setIdentity({ ...identity, enabled: props.enabled });
  const sourceId = `${props.sourceId.slice(0, 96)}:${identity.epoch}`;
  const currentId = useRef(sourceId);
  currentId.current = sourceId;
  const revision = useRef(0);
  const received = useRef<ViewportSnapshot | null>(null);
  const closing = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [held, setHeld] = useState<{ sourceId: string; html: string } | null>(null);
  const document = useMemo(
    () => ({
      sourceId,
      html: enabled
        ? (buildDocument?.(sourceId, latest.current.viewport) ??
          layoutHtml(body, 1, width, { sourceId, viewport: latest.current.viewport }))
        : "",
    }),
    [body, width, sourceId, buildDocument, enabled],
  );
  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const configure = useCallback(() => {
    const current = latest.current;
    if (!current.enabled || closing.current) return;
    view.current?.postMessage(
      JSON.stringify({
        type: "viewport.configure",
        sourceId: currentId.current,
        revision: ++revision.current,
        viewport: current.viewport,
      }),
    );
  }, []);
  const onMessage = useCallback(
    (event: { nativeEvent: { data: string } }) => {
      if (event.nativeEvent.data.length > VIEWPORT_LIMITS.message) return;
      const message = readViewportEvent(event.nativeEvent.data);
      if (message) {
        if (message.sourceId !== currentId.current) return;
        if (message.type === "viewport.ready" && message.revision === 0 && revision.current > 0) {
          configure();
          return;
        }
        if (message.revision !== revision.current) return;
        received.current = message.viewport;
        latest.current.onChange(message.viewport, message.scale);
        if (message.type === "viewport.released" && closing.current) {
          clearTimer();
          setHeld(null);
        }
      } else {
        try {
          const data = JSON.parse(event.nativeEvent.data);
          if (data?.sourceId === currentId.current) {
            latest.current.onDocumentMessage?.(data);
            if (data.type === "layout.ready") configure();
          }
        } catch {
          /* Malformed/obsolete events never reach another source. */
        }
      }
    },
    [clearTimer, configure],
  );
  useLayoutEffect(() => {
    clearTimer();
    if (props.enabled) {
      closing.current = false;
      revision.current = 0;
      received.current = null;
      setHeld(document);
    } else {
      if (!closing.current)
        view.current?.postMessage(
          JSON.stringify({ type: "viewport.dispose", sourceId, revision: ++revision.current }),
        );
      closing.current = true;
      timer.current = setTimeout(() => setHeld(null), 250);
    }
    return clearTimer;
  }, [props.enabled, document, sourceId, clearTimer]);
  useLayoutEffect(() => {
    if (!sameViewport(received.current, props.viewport)) configure();
  }, [props.viewport, configure]);
  useLayoutEffect(() => clearTimer, [clearTimer]);
  const source = useMemo(() => ({ html: held?.html ?? "", baseUrl: "about:blank" }), [held]);
  if (!held || held.sourceId !== sourceId) return null;
  return (
    <View style={props.enabled ? styles.root : styles.closing}>
      <WebView
        key={held.sourceId}
        ref={view}
        testID="office-layout"
        source={source}
        style={styles.root}
        originWhitelist={origins}
        onMessage={onMessage}
        onLoadEnd={configure}
        onShouldStartLoadWithRequest={allowLocalLayoutDocument}
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        domStorageEnabled={false}
        thirdPartyCookiesEnabled={false}
        cacheEnabled={false}
        incognito
      />
    </View>
  );
}
const styles = StyleSheet.create(() => ({
  root: { flex: 1, minHeight: 0 },
  closing: {
    position: "absolute",
    opacity: 0,
    pointerEvents: "none",
    width: "100%",
    height: "100%",
  },
}));
