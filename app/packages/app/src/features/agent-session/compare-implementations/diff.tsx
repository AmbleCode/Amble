import { useMemo, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { DiffDocument } from "@/git/diff-document";
import { useCheckoutDiffQuery } from "@/git/use-diff-query";
import { useChangesPreferences } from "@/hooks/use-changes-preferences";
import { useAppSettings } from "@/hooks/use-settings";

const comparisonDiffMode = { kind: "commit" } as const;

/** Same subscription and renderer as Changes; no mutation/review actions in this projection. */
export function ComparisonDiff({
  serverId,
  cwd,
  baseHead,
  active,
}: {
  serverId: string;
  cwd: string;
  baseHead: string;
  active: boolean;
}) {
  const { t } = useTranslation();
  const { settings } = useAppSettings();
  const { preferences } = useChangesPreferences();
  const diff = useCheckoutDiffQuery({
    serverId,
    cwd,
    mode: "base",
    baseRef: baseHead,
    enabled: active,
    queryScope: "compare-implementations",
  });
  const displayPreferences = useMemo(
    () => ({
      layout: "unified" as const,
      wrapLines: preferences.wrapLines,
      codeFontSize: settings.codeFontSize,
      monoFontFamily: settings.monoFontFamily,
    }),
    [preferences.wrapLines, settings.codeFontSize, settings.monoFontFamily],
  );
  if (!active) return null;
  let content: ReactNode;
  if (diff.isLoading) {
    content = <Text style={styles.note}>{t("compareImplementations.diffLoading")}</Text>;
  } else if (diff.payloadError || diff.diffTooLarge) {
    content = <Text style={styles.note}>{t("compareImplementations.diffUnavailable")}</Text>;
  } else if (diff.files.length) {
    content = (
      <DiffDocument
        files={diff.files}
        displayPreferences={displayPreferences}
        mode={comparisonDiffMode}
      />
    );
  } else {
    content = <Text style={styles.note}>{t("compareImplementations.diffEmpty")}</Text>;
  }
  return <View style={styles.root}>{content}</View>;
}
const styles = StyleSheet.create((theme) => ({
  root: { height: theme.spacing[24] * 4, minWidth: 0 },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
