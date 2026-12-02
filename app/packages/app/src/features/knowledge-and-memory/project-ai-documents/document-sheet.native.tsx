import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetBackground, SheetHandle, SheetHeaderView } from "@/components/adaptive-modal-sheet";
import {
  IsolatedBottomSheetModal,
  SheetVisibleFrame,
  systemBackPress,
  type IsolatedBottomSheetModalRef,
} from "@/components/ui/isolated-bottom-sheet-modal";
import type { DocumentSheetProps } from "./document-sheet";

const SNAP_POINTS = ["90%"];

/** Same parked-close pattern as workspace file sheets: cancellation keeps the editor mounted. */
export function DocumentSheet({ header, children, footer, active, onClose }: DocumentSheetProps) {
  const sheet = useRef<IsolatedBottomSheetModalRef>(null);
  const mounted = useRef(false);
  const presented = useRef(false);
  const closing = useRef(false);
  const { bottom } = useSafeAreaInsets();
  const footerStyle = useMemo(() => [styles.footer, { paddingBottom: bottom }], [bottom]);
  const footerView = useMemo(
    () => <View style={footerStyle}>{footer}</View>,
    [footer, footerStyle],
  );
  useEffect(() => {
    mounted.current = true;
    const controller = sheet.current;
    controller?.present();
    return () => {
      mounted.current = false;
      controller?.dismiss();
    };
  }, []);
  const close = useCallback(() => {
    sheet.current?.close();
  }, []);
  useEffect(() => {
    if (!active) return;
    return systemBackPress.subscribe(() => {
      close();
      return true;
    });
  }, [active, close]);
  const change = useCallback(
    (index: number) => {
      if (index >= 0) {
        presented.current = true;
        return;
      }
      if (!mounted.current || !presented.current || closing.current) return;
      presented.current = false;
      closing.current = true;
      void onClose()
        .then((closed) => {
          if (mounted.current && !closed) sheet.current?.snapToIndex(0);
          return closed;
        })
        .finally(() => {
          closing.current = false;
        });
    },
    [onClose],
  );
  return (
    <IsolatedBottomSheetModal
      ref={sheet}
      contextBridge={null}
      snapPoints={SNAP_POINTS}
      enableDynamicSizing={false}
      enablePanDownToClose
      enableContentPanningGesture={false}
      enableDismissOnClose={false}
      backgroundComponent={SheetBackground}
      handleComponent={SheetHandle}
      backdropOpacity={0.45}
      onChange={change}
      accessible={false}
    >
      <SheetVisibleFrame footer={footerView}>
        <View style={styles.body} testID="ai-document-editor">
          <SheetHeaderView header={header} onClose={close} />
          <View style={styles.content}>{children}</View>
        </View>
      </SheetVisibleFrame>
    </IsolatedBottomSheetModal>
  );
}
const styles = StyleSheet.create((theme) => ({
  body: { flex: 1, minHeight: 0 },
  content: { flex: 1, minHeight: 0, paddingHorizontal: theme.spacing[4] },
  footer: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[3],
    gap: theme.spacing[2],
  },
}));
