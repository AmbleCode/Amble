import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import {
  getDeviceBotPanelPreference,
  useBotPanelDocked,
  type BotPanelPreference,
} from "./panel-preference";

/**
 * Window width from which the panel sits beside the chat. Below it the panel is a sheet, so the
 * conversation never shrinks under roughly 480px (sidebar 280 + panel 320 + chat).
 */
export const BOT_DOCK_MIN_WIDTH = 1100;

const styles = StyleSheet.create(() => ({
  row: { flex: 1, minHeight: 0, minWidth: 0, flexDirection: "row" },
  chat: { flex: 1, minHeight: 0, minWidth: 0 },
}));

interface BotDockValue {
  /** The panel sits beside the chat (wide layout) rather than opening as a sheet. */
  docked: boolean;
  open: boolean;
  toggle(): void;
}

const BotDockContext = createContext<BotDockValue | null>(null);

/** The panel's open state for the nearest dock; null outside one, so the toggle can hide itself. */
export function useBotDock(): BotDockValue | null {
  return useContext(BotDockContext);
}

export interface BotDockProps {
  /** Builds the panel. Called only while the panel is open, so a closed panel reads nothing. */
  renderPanel(input: { compact: boolean; onClose(): void }): ReactNode;
  /** Title of the compact sheet. */
  sheetTitle: string;
  /** Device preference for the docked state; tests inject their own. */
  preference?: BotPanelPreference;
  children: ReactNode;
}

/**
 * Lays the Bot panel out beside the chat on wide windows and as the existing adaptive sheet on
 * compact ones. The docked state is remembered on this device; the sheet is transient. Opening,
 * closing or switching between the two never touches the chat, so drafts and running work stay.
 */
export function BotDock({ renderPanel, sheetTitle, preference, children }: BotDockProps) {
  const store = preference ?? getDeviceBotPanelPreference();
  const dockedOpen = useBotPanelDocked(store);
  const [sheetOpen, setSheetOpen] = useState(false);
  const { width } = useWindowDimensions();
  const compactFormFactor = useIsCompactFormFactor();
  const docked = !compactFormFactor && width >= BOT_DOCK_MIN_WIDTH;
  const open = docked ? dockedOpen : sheetOpen;
  const toggle = useCallback(() => {
    if (docked) void store.setDocked(!dockedOpen);
    else setSheetOpen((value) => !value);
  }, [docked, dockedOpen, store]);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const closeDocked = useCallback(() => void store.setDocked(false), [store]);
  const value = useMemo<BotDockValue>(() => ({ docked, open, toggle }), [docked, open, toggle]);
  const sheetHeader = useMemo(() => ({ title: sheetTitle }), [sheetTitle]);
  return (
    <BotDockContext.Provider value={value}>
      <View style={styles.row}>
        <View style={styles.chat}>{children}</View>
        {docked && dockedOpen ? renderPanel({ compact: false, onClose: closeDocked }) : null}
      </View>
      {!docked && (
        <AdaptiveModalSheet
          visible={sheetOpen}
          onClose={closeSheet}
          header={sheetHeader}
          scrollable={false}
          desktopHeight="85%"
          snapPoints={SHEET_SNAP_POINTS}
          testID="bot-panel-sheet"
        >
          {sheetOpen ? renderPanel({ compact: true, onClose: closeSheet }) : null}
        </AdaptiveModalSheet>
      )}
    </BotDockContext.Provider>
  );
}

const SHEET_SNAP_POINTS = ["100%"];
const EXPANDED = { expanded: true };
const COLLAPSED = { expanded: false };

/** The chat header control that shows or hides the Bot panel. Hidden when no panel is available. */
export function BotPanelToggle() {
  const dock = useBotDock();
  const { t } = useTranslation();
  if (!dock) return null;
  return (
    <Button
      size="sm"
      variant="ghost"
      leftIcon={SlidersHorizontal}
      accessibilityLabel={dock.open ? t("Close bot panel") : t("Open bot panel")}
      accessibilityState={dock.open ? EXPANDED : COLLAPSED}
      onPress={dock.toggle}
      testID="bot-panel-toggle"
    />
  );
}
