import { useCallback, useState, type ReactNode } from "react";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Flag } from "lucide-react-native";
import { StyleSheet } from "react-native-unistyles";
import { SafetyReportForm } from "./form";
import { isSafetyReportingEnabled } from "./config";
const label = "Report this app";
const header = { title: label };
export function SafetyReportButton({ getContent }: { getContent: () => string }) {
  const [excerpt, setExcerpt] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const open = useCallback(() => {
    if (!isSafetyReportingEnabled()) return;
    if (excerpt === null) setExcerpt(getContent());
    setVisible(true);
  }, [excerpt, getContent]);
  const close = useCallback(() => setVisible(false), []);
  const renderSheet = useCallback(
    (content: ReactNode) => (
      <AdaptiveModalSheet header={header} visible={visible} onClose={close} webOverlay>
        {content}
      </AdaptiveModalSheet>
    ),
    [visible, close],
  );
  if (!isSafetyReportingEnabled()) return null;
  return (
    <>
      <Pressable
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="report-shared-app"
        style={styles.trigger}
      >
        <Flag size={14} color={styles.icon.color} />
        <Text style={styles.text}>{label}</Text>
      </Pressable>
      {excerpt !== null ? (
        <SafetyReportForm initialExcerpt={excerpt} renderContainer={renderSheet} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: { xs: 44, md: 32 },
    minHeight: { xs: 44, md: 32 },
    justifyContent: "center",
    borderRadius: theme.borderRadius.sm,
  },
  icon: { color: theme.colors.foregroundMuted },
  text: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
