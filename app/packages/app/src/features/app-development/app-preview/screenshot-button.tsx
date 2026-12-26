import { useCallback } from "react";
import { Text } from "react-native";
import Camera from "lucide-react-native/icons/camera";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { usePaneContext } from "@/panels/pane-context";
import { getDesktopHost } from "@/desktop/host";
import { useScreenshotAction } from "./use-screenshot-action";

export function ScreenshotButton({ compact }: { compact: boolean }) {
  const { workspace, target } = usePaneContext();
  const { serverId, workspaceId } = workspace;
  const browserId = target.kind === "browser" ? target.browserId : "";
  const snapshot = useCallback(
    async () => (await getDesktopHost()?.browser?.captureElement?.(browserId)) ?? null,
    [browserId],
  );
  const { busy, capture, selectArea, cropSheet } = useScreenshotAction({
    serverId,
    workspaceId,
    sourceId: browserId,
    enabled: !!browserId,
    snapshot,
    failureMessage: "PREVIEW_SCREENSHOT_FAILED · Unable to capture the app viewport. Try again.",
  });
  return (
    <>
      <Tooltip delayDuration={0} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            leftIcon={Camera}
            loading={busy}
            disabled={busy || !browserId}
            accessibilityLabel="Attach app screenshot"
            testID="studio-attach-screenshot"
            onPress={capture}
            onLongPress={selectArea}
            delayLongPress={500}
          >
            {compact ? null : "Screenshot"}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" align="center" offset={8}>
          <Text style={styles.hint}>Attach app screenshot</Text>
        </TooltipContent>
      </Tooltip>
      {cropSheet}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  hint: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
