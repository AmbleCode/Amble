// Picking the Bots of a new group, for whoever does not drag one onto another.
import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { controlIconSize } from "@/components/ui/control-geometry";
import { PressHighlight } from "@/components/ui/press-highlight";
import { useBotsStrings } from "../kit/strings";
import { Text } from "../kit/components/text";
import { DotMascot } from "../mascot";
import type { Dot } from "../model";

function Member({ dot, picked, toggle }: { dot: Dot; picked: boolean; toggle(id: string): void }) {
  const { t } = useBotsStrings();
  const name = dot.name.trim() || t("Unnamed bot");
  const press = useCallback(() => toggle(dot.id), [toggle, dot.id]);
  const state = useMemo(() => ({ checked: picked }), [picked]);
  return (
    <PressHighlight
      accessibilityRole="checkbox"
      accessibilityLabel={name}
      accessibilityState={state}
      aria-checked={picked}
      onPress={press}
      style={styles.row}
      testID={`bot-group-member-${dot.id}`}
    >
      <DotMascot identity={dot.id} size={28} still />
      <Text style={styles.name} numberOfLines={1}>
        {name}
      </Text>
      {picked ? <Check size={controlIconSize.sm} color={styles.mark.color} /> : null}
    </PressHighlight>
  );
}

/** Mounted while open, so every opening starts from `first`. */
export function NewGroupSheet({
  bots,
  first,
  start,
  close,
}: {
  bots: readonly Dot[];
  /** The Bot it was opened from, already picked. */
  first: string | null;
  start(botIds: readonly string[]): void;
  close(): void;
}) {
  const { t } = useBotsStrings();
  const [picked, setPicked] = useState<readonly string[]>(first ? [first] : []);
  const toggle = useCallback(
    (id: string) =>
      setPicked((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id])),
    [],
  );
  const begin = useCallback(() => {
    close();
    start(picked);
  }, [close, start, picked]);
  const header = useMemo(() => ({ title: t("New group") }), [t]);
  const footer = useMemo(
    () => (
      <Button onPress={begin} disabled={picked.length < 2} testID="bot-group-start">
        {picked.length < 2
          ? t("Pick two or more Bots")
          : t("Start group with {0} Bots").replace("{0}", String(picked.length))}
      </Button>
    ),
    [begin, picked.length, t],
  );
  return (
    <AdaptiveModalSheet
      visible
      onClose={close}
      header={header}
      footer={footer}
      desktopMaxWidth={420}
      testID="bot-new-group-sheet"
    >
      <View>
        {bots.map((dot) => (
          <Member key={dot.id} dot={dot} picked={picked.includes(dot.id)} toggle={toggle} />
        ))}
      </View>
    </AdaptiveModalSheet>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    minHeight: 44,
    paddingHorizontal: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
  },
  name: { flex: 1, color: theme.colors.foreground },
  mark: { color: theme.colors.accent },
}));
