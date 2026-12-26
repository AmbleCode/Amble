import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import type { View } from "react-native";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { focusSettingsRow } from "@/components/settings/subpage";

export interface SheetState {
  open: boolean;
  /** Once opened, the sheet stays mounted so a form keeps what was typed. */
  opened: boolean;
  show: (row: View | null) => void;
  close: () => void;
  restoreFocus: () => void;
}

export function useSheetState(): SheetState {
  const [state, setState] = useState({ open: false, opened: false });
  const opener = useRef<View | null>(null);
  const restore = useRef(false);
  const show = useCallback((row: View | null) => {
    opener.current = row;
    restore.current = false;
    setState({ open: true, opened: true });
  }, []);
  const close = useCallback(() => {
    restore.current = true;
    setState((current) => ({ ...current, open: false }));
  }, []);
  const restoreFocus = useCallback(() => {
    if (!restore.current) return;
    restore.current = false;
    focusSettingsRow(opener.current);
  }, []);
  return useMemo(
    () => ({ ...state, show, close, restoreFocus }),
    [state, show, close, restoreFocus],
  );
}

export function RowSheet({
  state,
  title,
  children,
  testID,
}: {
  state: SheetState;
  title: string;
  children: ReactNode;
  testID: string;
}) {
  const header = useMemo(() => ({ title }), [title]);
  if (!state.opened) return null;
  return (
    <AdaptiveModalSheet
      header={header}
      visible={state.open}
      onClose={state.close}
      onDismiss={state.restoreFocus}
      keepMounted
      testID={testID}
    >
      {children}
    </AdaptiveModalSheet>
  );
}
