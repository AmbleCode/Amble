import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { PaneFind } from "@/pane-find";
import type { useFindInPage } from "./use-find-in-page";

/** Sits above the page, not over it: the page itself is drawn over its placeholder. */
export function BrowserFindBar({
  find,
  hidden,
}: {
  find: ReturnType<typeof useFindInPage>;
  hidden: boolean;
}) {
  const { t } = useTranslation();
  if (hidden || !find.open) return null;
  const { active, count, answered } = find.result;
  let status = "";
  if (find.query && answered) {
    status =
      count === 0
        ? t("paneFind.noMatches")
        : t("paneFind.position", { current: active, total: count });
  }
  return (
    <View style={styles.row} testID="browser-find-bar">
      <PaneFind
        ref={find.widgetRef}
        query={find.query}
        status={status}
        canNavigate={count > 0}
        onQueryChange={find.changeQuery}
        onNext={find.next}
        onPrevious={find.previous}
        onClose={find.close}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: { alignItems: "flex-end", padding: theme.spacing[2] },
}));
