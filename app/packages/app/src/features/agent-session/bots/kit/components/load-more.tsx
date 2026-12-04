import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";

/** The end of a list read a page at a time: Load more while there is more, nothing after. */
export function LoadMore({
  more,
  loading,
  onPress,
}: {
  more: boolean;
  loading: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  if (!more) return null;
  return (
    <View style={styles.root}>
      <Button size="sm" variant="secondary" loading={loading} onPress={onPress}>
        {t("Load more")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { alignItems: "center", paddingVertical: theme.spacing[2] },
}));
