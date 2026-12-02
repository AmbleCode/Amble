import React, { type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { ExtensionMark } from "./identity";

export function CuratedExtensionCard({
  name,
  subtitle,
  description,
  icon,
  badge,
  status,
  actions,
  note,
  details,
  identity = true,
}: {
  name: string;
  subtitle: string;
  description: string;
  icon?: ReactNode;
  /** Install state on the selected computer; shown beside the name so it is scanned first. */
  badge?: ReactNode;
  status?: ReactNode;
  actions: ReactNode;
  note: string;
  details?: ReactNode;
  /** Off in the detail view, which already shows the identity above the next action. */
  identity?: boolean;
}) {
  return (
    <View style={settingsStyles.card}>
      {identity ? (
        <View style={styles.header}>
          <ExtensionMark name={name}>{icon}</ExtensionMark>
          <View style={styles.headerText}>
            <View style={styles.titleRow}>
              <Text style={[settingsStyles.rowTitle, styles.title]}>{name}</Text>
              {badge}
            </View>
            <Text style={settingsStyles.rowHint}>{subtitle}</Text>
            <Text style={styles.description}>{description}</Text>
          </View>
        </View>
      ) : null}
      <View style={[styles.body, identity && settingsStyles.rowBorder]}>
        {status}
        <View style={styles.actions}>{actions}</View>
        <Text style={[settingsStyles.rowHint, styles.flushHint]}>{note}</Text>
        {details}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: theme.spacing[3],
    padding: theme.spacing[4],
  },
  headerText: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  title: { fontWeight: theme.fontWeight.medium },
  description: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[2],
  },
  body: { padding: theme.spacing[4], gap: theme.spacing[3], minWidth: 0 },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-start",
    gap: theme.spacing[2],
  },
  flushHint: { marginTop: 0 },
}));
