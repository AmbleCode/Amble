import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { Platform, View } from "react-native";
import { useRetainedPanelActive } from "@/components/retained-panel";

const noop = () => {};
const ActivityContext = createContext<() => void>(noop);
const WorkspaceActivityContext = createContext<(key: string) => void>(noop);

export const PreviewIdleActivityProvider = WorkspaceActivityContext.Provider;
export const previewIdleKey = (workspaceKey: string, tabId: string) =>
  JSON.stringify([workspaceKey, tabId]);

/** Native/WebView input adapters call this after forwarding actual user interaction. */
export function usePreviewActivity() {
  return useContext(ActivityContext);
}

const webStyle = {
  display: "flex",
  flexDirection: "column",
  flex: 1,
  minWidth: 0,
  minHeight: 0,
} as const;
const nativeStyle = { flex: 1, minWidth: 0, minHeight: 0 } as const;

export function PreviewActivityBoundary({
  onActivity,
  children,
}: {
  onActivity(): void;
  children: ReactNode;
}) {
  const visible = useRetainedPanelActive();
  const element = useRef<HTMLDivElement | null>(null);
  const activity = useCallback(() => {
    if (visible) onActivity();
  }, [onActivity, visible]);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "amble.preview.activity") return;
      // Opaque PDF frames cannot bubble DOM events. Only this preview's own frame may reset it.
      const frames = element.current?.querySelectorAll("iframe") ?? [];
      for (const frame of frames) {
        if (frame.contentWindow === event.source) {
          activity();
          return;
        }
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [activity]);
  const captureTouch = useCallback(() => {
    activity();
    return false;
  }, [activity]);
  const surface =
    Platform.OS === "web" ? (
      createElement(
        "div",
        {
          style: webStyle,
          ref: element,
          onPointerDownCapture: activity,
          onPointerMoveCapture: activity,
          onKeyDownCapture: activity,
          onInputCapture: activity,
          onWheelCapture: activity,
        },
        children,
      )
    ) : (
      <View
        style={nativeStyle}
        onStartShouldSetResponderCapture={captureTouch}
        onMoveShouldSetResponderCapture={captureTouch}
      >
        {children}
      </View>
    );
  return <ActivityContext.Provider value={activity}>{surface}</ActivityContext.Provider>;
}

export function WorkspacePreviewActivity({
  workspaceKey,
  tabId,
  children,
}: {
  workspaceKey: string;
  tabId: string;
  children: ReactNode;
}) {
  const record = useContext(WorkspaceActivityContext);
  const activity = useCallback(
    () => record(previewIdleKey(workspaceKey, tabId)),
    [record, workspaceKey, tabId],
  );
  return <PreviewActivityBoundary onActivity={activity}>{children}</PreviewActivityBoundary>;
}
