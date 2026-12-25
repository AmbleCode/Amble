import { useCallback, useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import Minimize from "lucide-react-native/icons/minimize";
import { useStudioExpansion } from "./presentation";
import { PreviewActionHint } from "./toolbar-layout";

export function ExpandedPreviewControls({
  children,
  visible,
  onClose,
}: {
  children?: ReactNode;
  visible?: boolean;
  onClose?: () => void;
}) {
  const { expanded, controlsOpen, closeControls, toggle } = useStudioExpansion();
  const header = useMemo(() => ({ title: "Preview controls" }), []);
  const restore = useCallback(() => {
    (onClose ?? closeControls)();
    toggle();
  }, [closeControls, onClose, toggle]);
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible ?? (expanded && controlsOpen)}
      onClose={onClose ?? closeControls}
      header={header}
      testID="expanded-preview-controls"
    >
      <View style={styles.content}>
        {children}
        {expanded ? (
          <Text style={styles.hint}>
            Press Escape or choose Standard view to restore the workspace.
          </Text>
        ) : null}
        {expanded ? (
          <PreviewActionHint label="Restore the workspace without restarting the app">
            <Button variant="ghost" leftIcon={Minimize} onPress={restore} testID="expanded-restore">
              Standard view
            </Button>
          </PreviewActionHint>
        ) : null}
      </View>
    </AdaptiveModalSheet>
  );
}
const styles = StyleSheet.create((theme) => ({
  content: { padding: theme.spacing[4], gap: theme.spacing[4] },
  hint: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
