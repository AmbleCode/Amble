import { useCallback, useMemo, type ReactNode } from "react";
import { useWindowDimensions } from "react-native";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { StyleSheet } from "react-native-unistyles";

export interface DocumentSheetProps {
  header: SheetHeader;
  children: ReactNode;
  footer: ReactNode;
  active: boolean;
  /** False keeps the editor open after a cancelled guard or failed draft flush. */
  onClose(): Promise<boolean>;
}

export function DocumentSheet({ header, children, footer, onClose }: DocumentSheetProps) {
  const close = useCallback(() => {
    void onClose();
  }, [onClose]);
  // The compact bottom sheet sizes its body to content; the editor's flexible host would then
  // measure zero and never mount. Give the body a real height on the sheet as well as desktop.
  const { height } = useWindowDimensions();
  const bodyStyle = useMemo(() => ({ minHeight: Math.max(240, height * 0.55) }), [height]);
  return (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={header}
      webOverlay
      scrollable={false}
      desktopMaxWidth={1000}
      desktopHeight="85%"
      snapPoints={["90%"]}
      bodyStyle={bodyStyle}
      contentStyle={styles.content}
      testID="ai-document-editor"
      footer={footer}
    >
      {children}
    </AdaptiveModalSheet>
  );
}
const styles = StyleSheet.create({ content: { flex: 1, minHeight: 0 } });
