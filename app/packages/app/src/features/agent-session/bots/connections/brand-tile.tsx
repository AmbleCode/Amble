import type { ComponentType } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { SERVICE_BRAND_MARK_IDS, ServiceBrandMark } from "@/components/icons/service-brand-marks";

interface ThemedMarkProps {
  providerId: string;
  size: number;
  uniProps?: (theme: Theme) => { color: string };
}

const ThemedMark = withUnistyles(ServiceBrandMark) as ComponentType<ThemedMarkProps>;
const markColor = (theme: Theme) => ({ color: theme.colors.foreground });

/** Aliases a catalog id, preset id or registered server name may use for a known mark. */
const MARK_ALIASES: Record<string, string> = {
  "google-mail": "gmail",
  gcal: "google-calendar",
  gdrive: "google-drive",
  gdocs: "google-docs",
  gsheets: "google-sheets",
  "microsoft-mail": "outlook",
  teams: "microsoft-teams",
};

/**
 * The brand mark id for an app or server name, or null when none matches. Matching is by whole
 * word so "github-enterprise" finds GitHub but "unlinear" does not find Linear.
 */
export function brandMarkIdFor(name: string): string | null {
  const key = name.trim().toLowerCase().replace(/\s+/g, "-");
  if (!key) return null;
  if (SERVICE_BRAND_MARK_IDS.includes(key)) return key;
  if (MARK_ALIASES[key]) return MARK_ALIASES[key];
  const words = key.split(/[^a-z0-9]+/).filter(Boolean);
  for (const word of words) {
    if (SERVICE_BRAND_MARK_IDS.includes(word)) return word;
    if (MARK_ALIASES[word]) return MARK_ALIASES[word];
  }
  return null;
}

/**
 * A bordered tile holding the app's brand mark. An app with no mark shows its first letter so
 * the list still reads as one family of cards.
 */
export function ConnectionBrandTile({
  name,
  compact = false,
}: {
  name: string;
  /** A smaller tile for a form field. */
  compact?: boolean;
}) {
  const size = compact ? 18 : 28;
  const markId = brandMarkIdFor(name);
  const initial = name.trim().charAt(0).toUpperCase();
  return (
    <View
      style={compact ? styles.tileCompact : styles.tile}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {markId ? (
        <ThemedMark providerId={markId} size={size} uniProps={markColor} />
      ) : (
        <Text style={styles.initial}>{initial || "?"}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  tile: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  tileCompact: {
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.sm,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  initial: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.lg,
    fontFamily: theme.fontFamily.ui,
    fontWeight: theme.fontWeight.medium,
  },
}));
