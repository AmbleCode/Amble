import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutHtml } from "./markup";
import {
  readViewportEvent,
  sameViewport,
  type ViewportSnapshot,
  type ViewportSurfaceProps,
} from "./viewport-state";

const frameStyle = { flex: 1, width: "100%", minHeight: 0, border: 0 } as const;
const closingStyle = {
  position: "absolute",
  visibility: "hidden",
  pointerEvents: "none",
  width: "100%",
  height: "100%",
  border: 0,
} as const;
const RELEASE_TIMEOUT = 250;

/** Root's exact hash permits only the fixed viewport bridge in this opaque origin. */
export function ViewportSurface(props: ViewportSurfaceProps) {
  const frame = useRef<HTMLIFrameElement>(null);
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
      html: layoutHtml(props.body, 1, props.width, { sourceId, viewport: latest.current.viewport }),
    }),
    [props.body, props.width, sourceId],
  );
  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  const configure = useCallback(() => {
    const current = latest.current;
    if (!current.enabled || closing.current) return;
    frame.current?.contentWindow?.postMessage(
      {
        type: "viewport.configure",
        sourceId: currentId.current,
        revision: ++revision.current,
        viewport: current.viewport,
      },
      "*",
    );
  }, []);
  useLayoutEffect(() => {
    function receive(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow) return;
      const message = readViewportEvent(event.data);
      if (!message || message.sourceId !== currentId.current) return;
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
    }
    window.addEventListener("message", receive);
    return () => {
      window.removeEventListener("message", receive);
      clearTimer();
    };
  }, [clearTimer, configure]);
  useLayoutEffect(() => {
    clearTimer();
    if (props.enabled) {
      closing.current = false;
      revision.current = 0;
      received.current = null;
      setHeld(document);
    } else {
      if (!closing.current)
        frame.current?.contentWindow?.postMessage(
          { type: "viewport.dispose", sourceId, revision: ++revision.current },
          "*",
        );
      closing.current = true;
      timer.current = setTimeout(() => setHeld(null), RELEASE_TIMEOUT);
    }
    return clearTimer;
  }, [props.enabled, document, sourceId, clearTimer]);
  useLayoutEffect(() => {
    if (!sameViewport(received.current, props.viewport)) configure();
  }, [props.viewport, configure]);
  // Render-time source fence: even the first replacement commit cannot show old markup.
  if (!held || held.sourceId !== sourceId) return null;
  return (
    <iframe
      ref={frame}
      title="Document layout"
      srcDoc={held.html}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      style={props.enabled ? frameStyle : closingStyle}
      onLoad={configure}
      data-testid="office-layout"
    />
  );
}
