import type { PluginTheme } from "@amble/plugin";
import { useMemo, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

// Public plugin UI exposes theme colors and host-owned inputs/links. Geometry follows app/docs/design.md.
export function useStyles(theme: PluginTheme, compact: boolean) {
  return useMemo(() => {
    const c = theme.colors;
    return StyleSheet.create({
      root: { flex: 1, minWidth: 0, backgroundColor: c.surface0 },
      content: { padding: compact ? 16 : 24, gap: 24, paddingBottom: 32 },
      row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
      stack: { gap: 8 },
      fill: { flex: 1, minWidth: 0 },
      title: { color: c.foreground, fontSize: 16, lineHeight: 24, fontWeight: "600" },
      text: { color: c.foreground, fontSize: 14, lineHeight: 20 },
      muted: { color: c.foregroundMuted, fontSize: 12, lineHeight: 18 },
      error: { color: c.statusDanger, fontSize: 14, lineHeight: 20 },
      warning: { color: c.statusWarning, fontSize: 12, lineHeight: 18 },
      card: {
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 8,
        padding: compact ? 16 : 24,
        backgroundColor: c.surface1,
        gap: 24,
        minWidth: 0,
      },
      messageDetail: { gap: 16, minWidth: 0 },
      messageTitle: { color: c.foregroundMuted, fontSize: 14, lineHeight: 20 },
      messageAuthor: {
        color: c.foreground,
        fontSize: 14,
        lineHeight: 20,
        fontWeight: "600",
      },
      messageRowFirst: { gap: 8, paddingBottom: 16, minWidth: 0 },
      messageRow: {
        gap: 8,
        paddingVertical: 16,
        minWidth: 0,
        borderTopWidth: 1,
        borderColor: c.border,
      },
      disclosureButton: {
        minHeight: 44,
        paddingVertical: 8,
        justifyContent: "center",
        alignSelf: "flex-start",
        maxWidth: "100%",
      },
      sourceDetails: { gap: 16, minWidth: 0 },
      excerpt: {
        color: c.foreground,
        fontSize: 15,
        lineHeight: 24,
      },
      excerptScroll: {
        maxHeight: compact ? 480 : 640,
        minWidth: 0,
        borderBottomWidth: 1,
        borderColor: c.border,
      },
      input: {
        color: c.foreground,
        backgroundColor: c.surface1,
        borderColor: c.border,
        borderWidth: 1,
        borderRadius: 8,
        padding: 12,
        minHeight: compact ? 44 : 40,
        fontSize: 14,
      },
      button: {
        minHeight: 44,
        maxWidth: "100%",
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 8,
        justifyContent: "center",
        alignItems: "center",
        flexDirection: "row",
        gap: 8,
      },
      primary: { backgroundColor: c.accent, borderColor: c.accent },
      primaryText: { color: c.accentForeground, fontSize: 14, lineHeight: 20, fontWeight: "600" },
      selected: { backgroundColor: c.surface2 },
      disabled: { opacity: 0.5 },
      listRow: {
        padding: 16,
        borderLeftWidth: 4,
        borderLeftColor: "transparent",
        borderBottomWidth: 1,
        borderColor: c.border,
        gap: 4,
        minHeight: 88,
        minWidth: 0,
      },
      split: { flexDirection: "row", alignItems: "flex-start", gap: 24 },
      list: {
        width: 320,
        gap: 0,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 8,
        overflow: "hidden",
        backgroundColor: c.surface1,
      },
      searchBox: { padding: 12 },
      sourceRail: { width: 72, gap: 8, alignItems: "center" },
      sourceWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
      sourceButton: {
        width: 64,
        minHeight: 64,
        padding: 8,
        gap: 4,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 8,
        borderWidth: 1,
        borderColor: "transparent",
      },
      sourceSelected: { backgroundColor: c.surface2, borderColor: c.accent },
      rowSelected: { backgroundColor: c.surface2, borderLeftColor: c.accent },
      sourceLabel: { color: c.foreground, fontSize: 12, lineHeight: 18, textAlign: "center" },
      tabs: {
        flexDirection: "row",
        flexWrap: "wrap",
        borderBottomWidth: 1,
        borderColor: c.border,
        gap: 16,
      },
      tab: {
        borderWidth: 0,
        borderRadius: 0,
        borderBottomWidth: 2,
        borderBottomColor: "transparent",
        backgroundColor: "transparent",
      },
      tabSelected: { borderBottomColor: c.accent },
      metadata: {
        flexDirection: compact ? "column" : "row",
        flexWrap: "wrap",
        gap: 8,
        minWidth: 0,
      },
      metaLabel: {
        width: compact ? undefined : 104,
        color: c.foregroundMuted,
        fontSize: 12,
        lineHeight: 20,
      },
      metaValue: {
        color: c.foreground,
        fontSize: 14,
        lineHeight: 20,
        flex: compact ? undefined : 1,
        maxWidth: "100%",
        minWidth: 0,
      },
      actionBar: {
        flexDirection: "row",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 8,
        borderTopWidth: 1,
        borderColor: c.border,
        paddingTop: 16,
      },
      detail: { flex: 1, minWidth: 0 },
      footer: {
        padding: compact ? 16 : 24,
        borderTopWidth: 1,
        borderColor: c.border,
        backgroundColor: c.surface0,
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 8,
      },
      link: { color: c.accent, fontSize: 12, lineHeight: 18 },
      badge: {
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 4,
      },
    });
  }, [theme, compact]);
}
export type Styles = ReturnType<typeof useStyles>;
export function Action({
  children,
  onPress,
  s,
  primary = false,
  disabled = false,
  selected = false,
  quiet = false,
}: {
  children: ReactNode;
  onPress(): void;
  s: Styles;
  primary?: boolean;
  disabled?: boolean;
  selected?: boolean;
  quiet?: boolean;
}) {
  const accessibilityState = useMemo(() => ({ disabled, selected }), [disabled, selected]);
  const style = useMemo(
    () => [
      s.button,
      primary && s.primary,
      selected && !quiet && s.selected,
      quiet && s.tab,
      quiet && selected && s.tabSelected,
      disabled && s.disabled,
    ],
    [s, primary, selected, disabled, quiet],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={accessibilityState}
      disabled={disabled}
      onPress={onPress}
      style={style}
    >
      <Text style={primary ? s.primaryText : s.text}>{children}</Text>
    </Pressable>
  );
}
export function Meta({ label, value, s }: { label: string; value: string; s: Styles }) {
  return (
    <View style={s.metadata}>
      <Text style={s.metaLabel}>{label}</Text>
      <Text selectable style={s.metaValue}>
        {value}
      </Text>
    </View>
  );
}
