// The New Bot place of the new layout: the shared New Bot screen (a name, what it does, how it
// should work) under a Close row. The unnamed Bot it names is made when the place opens (see
// `new-bot.ts`); Close leaves it as it is.
import { X } from "lucide-react-native";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { buttonGlyph } from "../kit/components/icon";
import { SharedScreen, type SharedLocation } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import { SHARED_SCREENS } from "./screens";

const CLOSE = buttonGlyph(X);
const NEW_BOT: SharedLocation = { view: "new-bot", params: {} };

export function NewBotPlace({ close }: { close(): void }) {
  const { t } = useBotsStrings();
  const Screen = SHARED_SCREENS["new-bot"];
  return (
    <View style={styles.place} testID="bots-next-new-bot-place">
      <View style={styles.top}>
        <Button
          size="sm"
          variant="ghost"
          leftIcon={CLOSE}
          onPress={close}
          testID="bots-next-new-bot-close"
        >
          {t("Close")}
        </Button>
      </View>
      <View style={styles.fill}>
        {Screen ? (
          <SharedScreen location={NEW_BOT}>
            <Screen />
          </SharedScreen>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  place: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  fill: { flex: 1, minHeight: 0 },
  top: {
    alignItems: "flex-start",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
}));
