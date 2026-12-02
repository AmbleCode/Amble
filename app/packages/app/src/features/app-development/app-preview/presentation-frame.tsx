import { View, StyleSheet } from "react-native";
import type { ReactNode } from "react";
export function StudioFrame({
  children,
  visible,
}: {
  children: ReactNode;
  visible: boolean;
  corner: boolean;
  enabled: boolean;
  sidePaneId: string | null;
  expanded: boolean;
  onExitExpanded: () => void;
  onShowAgent: () => void;
  onShowControls: () => void;
  exitLabel?: string;
  showFloatingActions?: boolean;
}) {
  return <View style={visible ? styles.visible : styles.hidden}>{children}</View>;
}

const styles = StyleSheet.create({ visible: { flex: 1 }, hidden: { display: "none" } });
