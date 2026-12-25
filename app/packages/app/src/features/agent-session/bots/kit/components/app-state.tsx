import Check from "lucide-react-native/icons/check";
import Clock from "lucide-react-native/icons/clock";
import Plug from "lucide-react-native/icons/plug";
import Plus from "lucide-react-native/icons/plus";
import { useMemo } from "react";
import { View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import type { Theme } from "@/styles/theme";
import { botsColor, type BotsRole } from "../tokens";
import { Icon, type KitIcon } from "./icon";
import { PressRow } from "./press-row";
import { translateLabel, useBotsLocale } from "../strings";

/**
 * Where an app stands for the person, as the round icon at the end of its row:
 * `add` (a press adds it), `connect` (added, account not connected; a press goes on),
 * `connected`, `requested` (waits on someone else) and `busy` (a press is under way).
 */
export type AppState = "add" | "connect" | "connected" | "requested" | "busy";

const GLYPH: Record<Exclude<AppState, "busy">, KitIcon> = {
  add: Plus,
  connect: Plug,
  connected: Check,
  requested: Clock,
};

const ROLE: Record<Exclude<AppState, "busy">, BotsRole> = {
  add: "foreground",
  connect: "foreground",
  connected: "success",
  requested: "muted-foreground",
};

const QuietSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: botsColor(theme, "muted-foreground"),
}));

export function AppStateIcon({
  state,
  label,
  onPress,
  disabled,
}: {
  state: AppState;
  /** What a screen reader says: the press, or where the app stands. */
  label: string;
  /** For `add` and `connect`, which a press moves on. */
  onPress?: () => void;
  disabled?: boolean;
}) {
  const locale = useBotsLocale();
  const shown = translateLabel(label, locale);
  const pressState = useMemo(() => ({ disabled: Boolean(disabled) }), [disabled]);
  if (state === "busy") {
    return (
      <View style={styles.slot}>
        <QuietSpinner accessibilityLabel={shown} />
      </View>
    );
  }
  const glyph = <Icon icon={GLYPH[state]} size={16} color={ROLE[state]} />;
  if (!((state === "add" || state === "connect") && onPress)) {
    return (
      <View accessible accessibilityLabel={shown} style={styles.slot}>
        {glyph}
      </View>
    );
  }
  return (
    <PressRow
      accessibilityRole="button"
      accessibilityLabel={shown}
      accessibilityState={pressState}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={[styles.slot, styles.round]}
    >
      {glyph}
    </PressRow>
  );
}

const styles = StyleSheet.create((theme) => ({
  slot: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  round: { borderRadius: theme.borderRadius.full, backgroundColor: botsColor(theme, "muted") },
}));
