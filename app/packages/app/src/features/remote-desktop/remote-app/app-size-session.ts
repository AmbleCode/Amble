import { useCallback, useRef, useState } from "react";
import { Dimensions, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type {
  StreamWindowSizeRequest,
  StreamWindowSizeResult,
} from "@getpaseo/protocol/remote-desktop";

interface SizeClient {
  resizeStreamWindow(
    sessionId: string,
    size: StreamWindowSizeRequest,
  ): Promise<StreamWindowSizeResult>;
}

function disabledSizeReason(control: boolean, ready: boolean, supported: boolean) {
  if (!control) return "Control access is required to resize this app.";
  if (!ready) return "Connect to the app before changing its size.";
  if (!supported)
    return "This host cannot resize this app window. Update the host or use an app that supports window sizing.";
  return undefined;
}

/** The viewer owns admission. The picker never opens, restarts or upgrades a session. */
export function useAppSizeSession(input: {
  serverId: string;
  sourceId: string;
  client: SizeClient | null;
  control: boolean;
  ready: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [session, setSession] = useState<{
    serverId: string;
    sourceId: string;
    sessionId: string;
    supported: boolean;
  } | null>(null);
  const active = useRef(session);
  const { serverId, sourceId, client, control, ready } = input;
  const bindSession = useCallback(
    (sessionId: string, supported: boolean) => {
      const next = { serverId, sourceId, sessionId, supported };
      active.current = next;
      setSession(next);
    },
    [serverId, sourceId],
  );
  const clearSession = useCallback((sessionId: string | null) => {
    if (active.current?.sessionId !== sessionId) return;
    active.current = null;
    setSession(null);
  }, []);
  const current = session?.serverId === serverId && session.sourceId === sourceId ? session : null;
  const disabledReason = disabledSizeReason(
    control,
    ready && current !== null,
    current?.supported === true,
  );
  const onApply = useCallback(
    async (size: StreamWindowSizeRequest): Promise<StreamWindowSizeResult> => {
      const bound = active.current;
      if (!control) return { status: "denied", code: "STREAM_INPUT_DENIED" };
      if (!ready || !client || !bound || bound.serverId !== serverId || bound.sourceId !== sourceId)
        return { status: "denied", code: "STREAM_REVOKED" };
      if (!bound.supported) return { status: "denied", code: "STREAM_RESIZE_UNSUPPORTED" };
      const result = await client.resizeStreamWindow(bound.sessionId, size);
      return active.current === bound ? result : { status: "denied", code: "STREAM_REVOKED" };
    },
    [client, control, ready, serverId, sourceId],
  );
  const open = useCallback(() => setVisible(true), []);
  const onClose = useCallback(() => setVisible(false), []);
  return {
    bindSession,
    clearSession,
    open,
    picker: {
      visible,
      onClose,
      scopeKey: JSON.stringify([serverId, sourceId, current?.sessionId]),
      disabledReason,
      onApply,
    },
  };
}

/** Sizes are logical pixels; video resolution and device pixel density are separate. */
export function useAppSizeMetrics() {
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [pane, setPane] = useState<{ width: number; height: number } | null>(null);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setPane((previous) =>
      previous?.width === width && previous.height === height ? previous : { width, height },
    );
  }, []);
  const display = Dimensions.get("screen");
  return {
    onLayout,
    safeSize: {
      width: Math.floor(
        Math.min(
          pane?.width ?? window.width,
          window.width - (insets?.left ?? 0) - (insets?.right ?? 0),
        ),
      ),
      height: Math.floor(
        Math.min(
          pane?.height ?? window.height,
          window.height - (insets?.top ?? 0) - (insets?.bottom ?? 0),
        ),
      ),
    },
    fullSize: { width: Math.floor(display.width), height: Math.floor(display.height) },
  };
}
