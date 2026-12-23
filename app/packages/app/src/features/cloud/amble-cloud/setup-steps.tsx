import Check from "lucide-react-native/icons/check";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";

const ThemedCheck = withUnistyles(Check);
const doneMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });

/** One numbered step on a connected rail. `current` is the step to act on; `done` shows a check. */
export function SetupStep({
  number,
  label,
  hint,
  state = "todo",
  last = false,
  children,
  testID,
}: {
  number: number;
  label: string;
  hint?: string;
  state?: "todo" | "current" | "done";
  last?: boolean;
  children?: ReactNode;
  testID?: string;
}) {
  const { t } = useTranslation();
  const current = state === "current";
  const done = state === "done";
  return (
    <View style={styles.step} testID={testID}>
      <View style={styles.rail} aria-hidden>
        {!last && <View style={styles.track} />}
        <View style={[styles.marker, current && styles.currentMarker]}>
          {done ? (
            <ThemedCheck size={14} uniProps={doneMapping} />
          ) : (
            <Text style={[styles.markerText, current && styles.currentMarkerText]}>{number}</Text>
          )}
        </View>
      </View>
      <View style={[styles.body, last && styles.lastBody]}>
        <View style={styles.heading}>
          <Text
            accessibilityRole="header"
            accessibilityLabel={
              done ? `${number}. ${label}, ${t("ambleCloud.setup.done")}` : `${number}. ${label}`
            }
            style={[styles.title, done && styles.doneTitle]}
          >
            {label}
          </Text>
          {hint ? <Text style={styles.hint}>{hint}</Text> : null}
        </View>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  step: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.spacing[3],
  },
  rail: {
    width: theme.spacing[6],
    alignItems: "center",
  },
  track: {
    position: "absolute",
    top: theme.spacing[3],
    bottom: 0,
    width: theme.borderWidth[1],
    backgroundColor: theme.colors.border,
  },
  marker: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface0,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius.full,
  },
  markerText: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  currentMarker: {
    borderColor: theme.colors.accent,
  },
  currentMarkerText: {
    color: theme.colors.accentBright,
  },
  body: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[6],
  },
  lastBody: {
    paddingBottom: 0,
  },
  heading: {
    gap: theme.spacing[1],
  },
  title: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  doneTitle: {
    fontWeight: theme.fontWeight.normal,
    color: theme.colors.foregroundMuted,
  },
  hint: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
  },
}));
