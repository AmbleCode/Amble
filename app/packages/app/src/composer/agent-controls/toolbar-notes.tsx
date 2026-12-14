import { Portal, PortalHost } from "@gorhom/portal";
import { createContext, useContext, useId, type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";

const ToolbarNoteHostContext = createContext<string | null>(null);

/**
 * A composer toolbar with a row of its own, beneath the controls, for their status notes. A note
 * laid out beside its control would set that control's width and squeeze the ones after it.
 */
export function ToolbarWithNotes({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const hostName = `composer-toolbar-notes-${useId()}`;
  return (
    <ToolbarNoteHostContext.Provider value={hostName}>
      <View style={style ?? styles.rows}>
        {children}
        {/* Renders nothing without a note, so an empty row takes no gap. */}
        <PortalHost name={hostName} />
      </View>
    </ToolbarNoteHostContext.Provider>
  );
}

/** The note row of the surrounding toolbar; null outside one. */
export function useToolbarNoteHost(): string | null {
  return useContext(ToolbarNoteHostContext);
}

/** Shows a note in the toolbar's note row, or in place when there is no such row. */
export function ToolbarNote({ host, children }: { host?: string | null; children: ReactNode }) {
  return host ? <Portal hostName={host}>{children}</Portal> : children;
}

const styles = StyleSheet.create((theme) => ({
  rows: { flexShrink: 0, gap: theme.spacing[1] },
}));
