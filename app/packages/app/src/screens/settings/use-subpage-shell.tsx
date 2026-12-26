import { useMemo, useState, type ReactNode } from "react";
import { useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";
import { StyleSheet } from "react-native-unistyles";
import { AppearanceText as Text } from "@/appearance/text";
import type { SettingsSubpageChrome } from "@/components/settings/subpage";

/**
 * The page header while a section shows one of its own detail pages. On desktop the detail page
 * draws its own heading; on compact the back header's button and system back close it first.
 */
export function useSettingsSubpageShell({
  isCompactLayout,
  title,
  onBack,
  actions,
}: {
  isCompactLayout: boolean;
  title: string | undefined;
  onBack: () => void;
  actions: ReactNode;
}) {
  const navigation = useNavigation();
  const [subpage, setSubpage] = useState<SettingsSubpageChrome | null>(null);
  const compactPage = isCompactLayout ? subpage : null;
  usePreventRemove(compactPage !== null, ({ data }) => {
    const { type } = data.action;
    if (compactPage && (type === "GO_BACK" || type === "POP")) compactPage.close();
    else navigation.dispatch(data.action);
  });
  const pageName = useMemo(
    () =>
      compactPage ? (
        <Text style={styles.name} numberOfLines={1}>
          {compactPage.title}
        </Text>
      ) : null,
    [compactPage],
  );
  const compactBack = compactPage?.close ?? onBack;
  return {
    setSubpage,
    title: subpage && !isCompactLayout ? undefined : title,
    onBack: isCompactLayout ? compactBack : undefined,
    actions: pageName ?? actions,
    scrollKey: subpage?.id ?? "",
  };
}

const styles = StyleSheet.create((theme) => ({
  name: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    marginRight: theme.spacing[2],
  },
}));
