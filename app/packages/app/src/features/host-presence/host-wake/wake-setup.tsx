import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";

/** Help only: opening this disclosure never changes permissions or saved setup. */
export function WakeSetup({
  legacy = false,
  reveal = false,
}: {
  legacy?: boolean;
  reveal?: boolean;
}) {
  const { expanded, toggle } = useWakeSetupDisclosure(reveal);
  return (
    <View>
      <WakeSetupToggle expanded={expanded} onToggle={toggle} />
      {expanded ? <WakeSetupDetails legacy={legacy} /> : null}
    </View>
  );
}

/** Shared disclosure state so a row can place the toggle and its help separately. */
export function useWakeSetupDisclosure(reveal = false) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (reveal) setExpanded(true);
  }, [reveal]);
  const toggle = useCallback(() => setExpanded((previous) => !previous), []);
  return { expanded, toggle };
}

export function WakeSetupToggle({
  expanded,
  onToggle,
  style,
}: {
  expanded: boolean;
  onToggle: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  const expandedState = useMemo(() => ({ expanded }), [expanded]);
  return (
    <Button
      variant="ghost"
      size="sm"
      style={[styles.toggle, style]}
      leftIcon={expanded ? ChevronDown : ChevronRight}
      accessibilityState={expandedState}
      onPress={onToggle}
      testID="host-wake-setup-toggle"
    >
      {t("settings.host.wake.setup")}
    </Button>
  );
}

export function WakeSetupDetails({ legacy = false }: { legacy?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={styles.details} testID="host-wake-setup-details">
      <Text style={settingsStyles.rowHint}>{t("settings.host.wake.description")}</Text>
      <Text style={settingsStyles.rowHint}>{t("settings.host.wake.setupConnect")}</Text>
      <Text style={settingsStyles.rowHint}>
        {t(
          legacy
            ? "settings.host.wake.setupLegacyPermission"
            : "settings.host.wake.setupPermission",
        )}
      </Text>
      <Text style={settingsStyles.rowHint}>{t("settings.host.wake.setupHardware")}</Text>
      <Text style={settingsStyles.rowHint}>{t("settings.host.wake.setupRemembered")}</Text>
      <Text style={settingsStyles.rowHint}>{t("settings.host.wake.setupSleeping")}</Text>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  toggle: { alignSelf: "flex-start" },
  details: { gap: theme.spacing[2], paddingTop: theme.spacing[2] },
}));
