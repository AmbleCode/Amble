import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { PreviewAuthenticationController } from "./controller";
import { createPreviewAuthLauncher } from "./web-launcher";
import { previewAuthMessage } from "./messages";
import type { PreviewAuthenticationPort, PreviewAuthState } from "./contracts";
export function PreviewAuthenticationSurface({
  port,
  title = "This app",
  active = true,
}: {
  port?: PreviewAuthenticationPort;
  title?: string;
  active?: boolean;
}) {
  if (!port) return null;
  return <BoundPreviewAuthenticationSurface port={port} title={title} active={active} />;
}
function BoundPreviewAuthenticationSurface({
  port,
  title,
  active,
}: {
  port: PreviewAuthenticationPort;
  title: string;
  active: boolean;
}) {
  const retired = useRef<{ port?: PreviewAuthenticationPort; intent?: string }>({ port });
  if (retired.current.port !== port) retired.current = { port };
  const controller = useMemo(
    () =>
      port && active
        ? new PreviewAuthenticationController(port, createPreviewAuthLauncher(port), Date.now, {
            retiredIntent: retired.current.intent,
            onRetire: (id) => {
              if (retired.current.port === port) retired.current.intent = id;
            },
          })
        : undefined,
    [port, active],
  );
  const compact = useIsCompactFormFactor();
  const [state, setState] = useState<PreviewAuthState>({ phase: "idle" });
  const continueAuthentication = useCallback(() => controller?.continue(), [controller]);
  const cancelAuthentication = useCallback(() => void controller?.cancel(), [controller]);
  useEffect(() => {
    if (!controller || !active) return;
    const off = controller.subscribe(setState);
    const stop = controller.startPolling();
    return () => {
      off();
      stop();
    };
  }, [controller, active]);
  if (!controller || ["idle", "unavailable"].includes(state.phase)) return null;
  const ready = state.phase === "ready",
    waiting = state.phase === "waiting";
  const message = previewAuthMessage(state, title);
  return (
    <View style={styles.root} testID="preview-authentication" accessibilityLiveRegion="polite">
      <View style={styles.copy}>
        <Text style={styles.text}>{message}</Text>
        {state.hostname ? <Text style={styles.hint}>{state.hostname}</Text> : null}
      </View>
      <View style={styles.actions}>
        {ready ? (
          <Button size={compact ? "md" : "sm"} variant="default" onPress={continueAuthentication}>
            Continue sign-in
          </Button>
        ) : null}
        {ready || waiting ? (
          <Button size={compact ? "md" : "sm"} variant="ghost" onPress={cancelAuthentication}>
            Cancel
          </Button>
        ) : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  root: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
    padding: theme.spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  copy: { flexGrow: 1, flexShrink: 1, flexBasis: 180, minWidth: 180, gap: theme.spacing[1] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
