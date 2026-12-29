// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { AppearanceText as Text } from "@/appearance/text";
import { useMemo, type ReactNode } from "react";
import { View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { ExternalLink, type ExternalLinkProps } from "@/components/ui/external-link";
import { HeadingTrailing } from "./heading-trailing";
import { SettingsInfoTip } from "./settings-info-tip";
import { settingsStyles } from "@/styles/settings";

interface SettingsSectionProps {
  title: string;
  /** An icon before the section title. */
  leading?: ReactNode;
  /**
   * Render the section's own heading. Off when the page chrome already names
   * the destination, so the same name is not shown twice. Info and trailing
   * controls stay; `title` still names the info tooltip.
   */
  heading?: boolean;
  /** A short line under the title, such as which computer the section acts on. */
  subtitle?: string;
  /**
   * What this section is for. Renders as an info tooltip on the header; a
   * paragraph between the header and the card is wrong (docs/design.md §7).
   */
  info?: ReactNode;
  /**
   * A page outside the app, such as the docs, shown at the header's end as "Label ↗". Its glyph
   * sits as far inside the card's edge as the title does on the other side.
   */
  link?: Pick<ExternalLinkProps, "href" | "label" | "accessibilityLabel" | "tooltip" | "testID">;
  /** An action at the header's end, such as Refresh or Add. A link to a page is `link`. */
  trailing?: ReactNode;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  onLayout?: (event: LayoutChangeEvent) => void;
  /**
   * Drops the section's bottom margin. Use when the section is the last child
   * of a SettingsGroup, so the group's own bottom margin owns the trailing gap.
   */
  flush?: boolean;
  children: ReactNode;
}

/**
 * A card that stands on a page with no heading of its own. Without it, whatever follows sits flush
 * against the card.
 */
export function SettingsBlock({ children }: { children: ReactNode }) {
  return <View style={settingsStyles.section}>{children}</View>;
}

/**
 * iOS-style grouped settings block: muted label + children stacked with a
 * consistent gap. The single primitive used for every section across settings;
 * don't reach for ad-hoc `<Text>` headers or bare card margins.
 */
export function SettingsSection({
  title,
  heading = true,
  subtitle,
  leading,
  info,
  link,
  trailing,
  testID,
  style,
  onLayout,
  flush,
  children,
}: SettingsSectionProps) {
  const sectionStyle = useMemo(
    () => [settingsStyles.section, flush ? styles.flush : null, style],
    [flush, style],
  );
  const showHeader =
    heading || Boolean(info) || Boolean(link) || Boolean(trailing) || Boolean(leading);
  return (
    <View style={sectionStyle} testID={testID} onLayout={onLayout}>
      {showHeader ? (
        <View style={styles.header}>
          <View style={styles.titleRow}>
            {leading}
            {heading ? (
              <Text
                accessibilityRole="header"
                style={[settingsStyles.sectionHeaderTitle, styles.title]}
              >
                {title}
              </Text>
            ) : null}
            {info ? (
              <SettingsInfoTip
                title={title}
                info={info}
                testID={testID ? `${testID}-info` : undefined}
              />
            ) : null}
          </View>
          {link ? (
            <View style={styles.link}>
              <ExternalLink {...link} />
            </View>
          ) : null}
          <HeadingTrailing>{trailing}</HeadingTrailing>
        </View>
      ) : null}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      <View style={styles.content}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  header: {
    // A trailing action adds no height, so its hit area reaches into the card below. Paint the
    // header above the card so a wrapped action stays clickable at narrow widths.
    zIndex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    marginBottom: theme.spacing[3],
    marginLeft: theme.spacing[1],
  },
  // Mirrors the header's marginLeft, so the link's glyph and the title's sit on matching rails.
  link: {
    marginRight: theme.spacing[1],
  },
  titleRow: {
    flexShrink: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  title: {
    flexShrink: 1,
  },
  // Sits close under the title; the header's bottom margin moves below it.
  subtitle: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    marginTop: -theme.spacing[2],
    marginBottom: theme.spacing[3],
    marginLeft: theme.spacing[1],
  },
  content: {
    gap: theme.spacing[3],
  },
  flush: {
    marginBottom: 0,
  },
}));
