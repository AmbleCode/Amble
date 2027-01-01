// The Chats places of Bots: the list of every chat a Bot has and every team chat, and
// New chat's choice of whom to talk to. Beside the Bots column they take the chat's place under a
// Close row; on a phone the list is the Chats tab and New chat is a place of its own. Where the
// screen's own Back already leaves the place, the Close row is not drawn.
import X from "lucide-react-native/icons/x";
import { useBotsStrings } from "../kit/strings";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { buttonGlyph } from "../kit/components/icon";
import { SharedScreen, useSharedNavigation, type SharedLocation } from "../kit/compat/expo-router";
import { botsColor } from "../kit/tokens";
import { SHARED_SCREENS } from "./screens";

const CLOSE = buttonGlyph(X);
const LOCATIONS: Record<"conversations" | "new-conversation", SharedLocation> = {
  conversations: { view: "conversations", params: {} },
  "new-conversation": { view: "new-conversation", params: {} },
};

export function ChatsPlace({
  view,
  close,
  overChats = false,
}: {
  view: "conversations" | "new-conversation";
  close(): void;
  /** The Chats list is open beneath this place, so Back returns to it and Close leaves both. */
  overChats?: boolean;
}) {
  const { t } = useBotsStrings();
  const { stack } = useSharedNavigation();
  // Back pops one place and Close returns to the first: with only one place beneath, they match.
  const backCloses = !overChats && stack.length === 2 && stack[1]?.view === view;
  const Screen = SHARED_SCREENS[view];
  return (
    <View style={styles.place} testID={`bots-next-${view}-place`}>
      {backCloses ? null : (
        <View style={styles.top}>
          <Button
            size="sm"
            variant="ghost"
            leftIcon={CLOSE}
            onPress={close}
            testID={`bots-next-${view}-close`}
          >
            {t("Close")}
          </Button>
        </View>
      )}
      <View style={styles.fill}>
        {Screen ? (
          <SharedScreen location={LOCATIONS[view]}>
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
