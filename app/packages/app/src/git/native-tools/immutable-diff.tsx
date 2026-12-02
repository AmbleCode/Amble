import { useCallback, useMemo } from "react";
import { Text, View } from "react-native";
import type { ParsedDiffFile } from "@getpaseo/protocol/messages";
import { DiffDocument } from "@/git/diff-document";
import { useChangesPreferences } from "@/hooks/use-changes-preferences";
import { useAppSettings } from "@/hooks/use-settings";
import { useIsCompactFormFactor } from "@/constants/layout";
import { DiffLayoutToggle, resolveDiffLayout } from "@/git/diff-pane";
import { isWeb } from "@/constants/platform";
import { useGitToolsCopy } from "./use-copy";
import { gitToolsStyles as styles } from "./styles";
export function GitImmutableDiff({ file }: { file: ParsedDiffFile | null | undefined }) {
  const copy = useGitToolsCopy();
  const { settings } = useAppSettings();
  const { preferences, updatePreferences } = useChangesPreferences();
  const compact = useIsCompactFormFactor();
  const displayPreferences = useMemo(
    () => ({
      layout: resolveDiffLayout(preferences.layout, isWeb && !compact),
      wrapLines: preferences.wrapLines,
      codeFontSize: settings.codeFontSize,
      monoFontFamily: settings.monoFontFamily,
    }),
    [
      preferences.layout,
      preferences.wrapLines,
      settings.codeFontSize,
      settings.monoFontFamily,
      compact,
    ],
  );
  const files = useMemo(() => (file ? [file] : []), [file]);
  const mode = useMemo(() => ({ kind: "commit" as const }), []);
  const toggleLayout = useCallback(() => {
    void updatePreferences({ layout: preferences.layout === "unified" ? "split" : "unified" });
  }, [updatePreferences, preferences.layout]);
  if (!file)
    return (
      <View style={styles.stack}>
        <Text style={styles.muted}>
          {copy("This file's structured diff is unavailable from this computer.")}
        </Text>
      </View>
    );
  return (
    <View style={styles.root} testID="git-immutable-diff">
      {isWeb && !compact ? (
        <View style={styles.header}>
          <DiffLayoutToggle
            layout={preferences.layout}
            isMobile={compact}
            onToggle={toggleLayout}
            testID="git-read-diff-layout"
          />
        </View>
      ) : null}
      <DiffDocument files={files} displayPreferences={displayPreferences} mode={mode} />
    </View>
  );
}
