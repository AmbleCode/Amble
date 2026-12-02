import { useCallback, type ReactNode } from "react";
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
      contentStyle={styles.content}
      testID="ai-document-editor"
      footer={footer}
    >
      {children}
    </AdaptiveModalSheet>
  );
}
const styles = StyleSheet.create({ content: { flex: 1, minHeight: 0 } });
