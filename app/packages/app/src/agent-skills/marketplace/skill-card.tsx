import { useCallback, useMemo } from "react";
import { Image, Text, View, type PressableStateCallbackType } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";
import type { Theme } from "@/styles/theme";
import type { CuratedSkill } from "./curated-skills";
import { skillThumbnailSource } from "./thumbnails";

const ThemedCheck = withUnistyles(Check);
const accentIcon = (theme: Theme) => ({ color: theme.colors.accent });

/**
 * One marketplace listing. The whole card is the "Review & install" action: it
 * opens the skill detail, which describes the skill before anything is written.
 */
export function SkillCard({
  skill,
  width,
  installed,
  onSelect,
}: {
  skill: CuratedSkill;
  width: number | "100%";
  installed: boolean;
  onSelect(skill: CuratedSkill): void;
}) {
  const { t } = useTranslation();
  const thumbnail = skillThumbnailSource(skill.id);
  const source = useMemo(() => thumbnail, [thumbnail]);
  const select = useCallback(() => onSelect(skill), [onSelect, skill]);
  const size = useMemo(() => ({ width }), [width]);
  const cardStyle = useCallback(
    ({ pressed, hovered }: PressableStateCallbackType & { hovered?: boolean }) => [
      styles.card,
      size,
      (Boolean(hovered) || pressed) && styles.cardActive,
    ],
    [size],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        installed
          ? t("settings.host.skills.marketplace.viewAccessibility", { name: skill.title })
          : t("settings.host.skills.marketplace.installAccessibility", { name: skill.title })
      }
      accessibilityHint={t("settings.host.skills.marketplace.cardHint")}
      onPress={select}
      style={cardStyle}
      testID={`skill-marketplace-card-${skill.id}`}
    >
      <View style={styles.media}>
        {source ? (
          <Image
            source={source}
            resizeMode="cover"
            accessibilityLabel={t("settings.host.skills.marketplace.artwork", {
              name: skill.title,
            })}
            style={styles.image}
          />
        ) : (
          <View style={styles.fallback}>
            <Text style={styles.monogram}>{skill.title.slice(0, 1)}</Text>
          </View>
        )}
        {installed ? (
          <View style={styles.badge} testID={`skill-marketplace-installed-${skill.id}`}>
            <ThemedCheck size={13} uniProps={accentIcon} />
            <Text style={styles.badgeText}>{t("settings.host.skills.marketplace.installed")}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.body}>
        <Text style={styles.category}>{skill.category}</Text>
        <Text style={styles.title} numberOfLines={1}>
          {skill.title}
        </Text>
        <Text style={styles.summary} numberOfLines={2}>
          {skill.summary}
        </Text>
        <View style={styles.footer}>
          <Text style={styles.source} numberOfLines={1}>
            {t("settings.host.skills.marketplace.curated")}
          </Text>
          <Text style={styles.action}>
            {installed
              ? t("settings.host.skills.marketplace.viewDetails")
              : t("settings.host.skills.marketplace.install")}
            {" \u2192"}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    borderRadius: theme.borderRadius.xl,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardActive: {
    backgroundColor: theme.colors.surface2,
    borderColor: theme.colors.borderAccent,
  },
  media: {
    width: "100%",
    aspectRatio: 1.6,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: "100%",
  },
  fallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  monogram: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize["4xl"],
    fontWeight: theme.fontWeight.medium,
  },
  badge: {
    position: "absolute",
    top: theme.spacing[3],
    right: theme.spacing[3],
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  badgeText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  body: {
    padding: theme.spacing[4],
    gap: theme.spacing[2],
  },
  category: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.medium,
  },
  summary: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 19,
    minHeight: 38,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    marginTop: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  source: {
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
    flexShrink: 1,
  },
  action: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
}));
