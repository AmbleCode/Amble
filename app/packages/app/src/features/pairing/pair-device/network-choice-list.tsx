import { useCallback, useEffect, useMemo, useRef } from "react";
import { Platform, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import { CONTROL_HEIGHTS } from "@/components/ui/control-geometry";

interface Network {
  interfaceName: string;
  address: string;
}
export const networkKey = (item: Network) => JSON.stringify([item.interfaceName, item.address]);

export function NetworkChoiceList({
  choices,
  selected,
  choose,
  disabled,
  label,
}: {
  choices: Network[];
  selected: string;
  choose: (key: string) => void;
  disabled: boolean;
  label: string;
}) {
  const group = useRef<View>(null);
  const selectedIndex = choices.findIndex((item) => networkKey(item) === selected);
  useEffect(() => {
    if (Platform.OS !== "web" || disabled) return undefined;
    const node = group.current;
    if (!(node instanceof HTMLElement)) return undefined;
    const keydown = (event: KeyboardEvent) => {
      let next = selectedIndex;
      if (event.key === "ArrowDown" || event.key === "ArrowRight") next++;
      else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next--;
      else if (event.key === "Home") next = 0;
      else if (event.key === "End") next = choices.length - 1;
      else return;
      const index = Math.max(0, Math.min(choices.length - 1, next));
      if (!choices[index]) return;
      event.preventDefault();
      choose(networkKey(choices[index]));
      node.querySelectorAll<HTMLElement>('[role="radio"]')[index]?.focus();
    };
    node.addEventListener("keydown", keydown);
    return () => node.removeEventListener("keydown", keydown);
  }, [choices, choose, disabled, selectedIndex]);
  return (
    <View ref={group} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {choices.length ? (
        choices.map((item, index) => (
          <NetworkRow
            key={networkKey(item)}
            item={item}
            selected={selected === networkKey(item)}
            choose={choose}
            disabled={disabled}
            first={index === 0}
            tabbable={index === (selectedIndex < 0 ? 0 : selectedIndex)}
          />
        ))
      ) : (
        <Text style={styles.empty}>No eligible local network address is available.</Text>
      )}
    </View>
  );
}

function NetworkRow({
  item,
  selected,
  choose,
  disabled,
  first,
  tabbable,
}: {
  item: Network;
  selected: boolean;
  choose: (key: string) => void;
  disabled: boolean;
  first: boolean;
  tabbable: boolean;
}) {
  const select = useCallback(() => choose(networkKey(item)), [choose, item]);
  const state = useMemo(() => ({ checked: selected, disabled }), [selected, disabled]);
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${item.interfaceName} · ${item.address}${selected ? " · Selected" : ""}`}
      accessibilityState={state}
      aria-checked={selected}
      disabled={disabled}
      tabIndex={disabled || !tabbable ? -1 : 0}
      onPress={select}
      style={[styles.row, !first && styles.border, disabled && styles.disabled]}
    >
      <View style={[styles.radio, selected && styles.radioSelected]}>
        {selected ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.content}>
        <Text style={styles.name}>{item.interfaceName}</Text>
        <Text style={styles.address}>{item.address}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[3],
    minHeight: CONTROL_HEIGHTS.md,
  },
  border: { borderTopWidth: 1, borderTopColor: theme.colors.border },
  disabled: { opacity: theme.opacity[50] },
  content: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  name: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foreground,
  },
  address: {
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  empty: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    paddingVertical: theme.spacing[3],
  },
  radio: {
    width: 20,
    height: 20,
    borderWidth: 1,
    borderRadius: theme.borderRadius.base,
    borderColor: theme.colors.border,
    alignItems: "center",
    justifyContent: "center",
  },
  radioSelected: { borderColor: theme.colors.accent },
  dot: {
    width: 10,
    height: 10,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.accent,
  },
}));
