import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { CircleCheck } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useChordsStyles } from "../styles";
import { hubStyles } from "./hub-styles";

const ClearIcon = withUnistyles(CircleCheck, (theme) => ({ color: theme.colors.statusSuccess }));

/** Needs you with nothing in it: one quiet card, in both Bots layouts. */
export function CaughtUp() {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  return (
    <View style={hubStyles.clear} testID="bot-hub-clear">
      <ClearIcon size={18} />
      <Text style={styles.botRowName}>
        {t("botsHome.caughtUp", { defaultValue: "All caught up" })}
      </Text>
    </View>
  );
}
