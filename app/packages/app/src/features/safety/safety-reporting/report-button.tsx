import { useCallback, useState, type ReactNode } from "react";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Text } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import Flag from "lucide-react-native/icons/flag";
import { StyleSheet } from "react-native-unistyles";
import { bySizing } from "@/components/ui/control-geometry";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SafetyReportForm } from "./form";
import { isSafetyReportingEnabled } from "./config";
const header = { title: "Report AI response" };
export function SafetyReportButton({
  getContent,
  scope = "response",
  label = "Report AI response",
}: {
  getContent: () => string;
  scope?: "response" | "application";
  label?: string;
}) {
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
      <AdaptiveModalSheet
        header={scope === "response" ? header : { title: label }}
        visible={visible}
        onClose={close}
        webOverlay
      >
        {content}
      </AdaptiveModalSheet>
    ),
    [visible, close, scope, label],
  );
  if (!isSafetyReportingEnabled()) return null;
  return (
    <>
      <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild>
          <Pressable
            onPress={open}
            accessibilityRole="button"
            accessibilityLabel={label}
            testID="report-ai-response"
            style={styles.trigger}
          >
            <Flag size={14} color={styles.icon.color} />
            {scope === "application" ? <Text style={styles.tooltip}>{label}</Text> : null}
          </Pressable>
        </TooltipTrigger>
        <TooltipContent side="top">
          <Text style={styles.tooltip}>{label}</Text>
        </TooltipContent>
      </Tooltip>
      {excerpt !== null ? (
        <SafetyReportForm scope={scope} initialExcerpt={excerpt} renderContainer={renderSheet} />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  trigger: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: bySizing({ touch: 44, pointer: 32 }),
    minHeight: bySizing({ touch: 44, pointer: 32 }),
    justifyContent: "center",
    borderRadius: theme.borderRadius.sm,
  },
  icon: { color: theme.colors.foregroundMuted },
  tooltip: { color: theme.colors.popoverForeground, fontSize: theme.fontSize.sm },
}));
