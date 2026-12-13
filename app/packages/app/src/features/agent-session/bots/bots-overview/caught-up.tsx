import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { CircleCheck } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useChordsStyles } from "../styles";
import { hubStyles } from "./hub-styles";

const ClearIcon = withUnistyles(CircleCheck, (theme) => ({ color: theme.colors.statusSuccess }));

/** Needs you with nothing in it on a wide window: one quiet card, in both Bots layouts. */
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

/** The previous layout's card on a phone, which stands alone without a heading. */
export function PhoneCaughtUp() {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  return (
    <View style={hubStyles.clear} testID="bot-hub-clear">
      <ClearIcon size={22} />
      <View style={hubStyles.clearText}>
        <Text style={styles.botRowName}>{t("You're all caught up")}</Text>
        <Text style={styles.botRowSecondary}>
          {t("Bots will appear here when they need an approval or hit a problem.")}
        </Text>
      </View>
    </View>
  );
}
