import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { botsComputerLiveKeys } from "./computer-pane-keys";

/** Only what a phone keyboard cannot send; Enter and Backspace come from the keyboard itself. */
const PHONE_KEYS = [
  { key: "Tab", text: "⇥", label: botsComputerLiveKeys.tab },
  { key: "Escape", text: "Esc", label: botsComputerLiveKeys.escape },
  { key: "ArrowLeft", text: "←", label: botsComputerLiveKeys.arrowLeft },
  { key: "ArrowUp", text: "↑", label: botsComputerLiveKeys.arrowUp },
  { key: "ArrowDown", text: "↓", label: botsComputerLiveKeys.arrowDown },
  { key: "ArrowRight", text: "→", label: botsComputerLiveKeys.arrowRight },
] as const;

export function PhoneKeys({ onKey }: { onKey(key: string): void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.keys} accessibilityLabel={t(botsComputerLiveKeys.keys)}>
      {PHONE_KEYS.map((entry) => (
        <PhoneKey key={entry.key} entry={entry} onKey={onKey} />
      ))}
    </View>
  );
}

function PhoneKey({
  entry,
  onKey,
}: {
  entry: (typeof PHONE_KEYS)[number];
  onKey(key: string): void;
}) {
  const { t } = useTranslation();
  return (
    <Button
      size="sm"
      variant="outline"
      accessibilityLabel={t(entry.label)}
      onPress={() => onKey(entry.key)}
    >
      {entry.text}
    </Button>
  );
}

const styles = StyleSheet.create((theme) => ({
  keys: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[1],
    padding: theme.spacing[1],
  },
}));
