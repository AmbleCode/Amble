import { useCallback } from "react";
import { useFocusEffect, useNavigation, usePathname } from "expo-router";
import { Alert, AppState, BackHandler, Platform } from "react-native";
import { useTranslation } from "react-i18next";
const alwaysHome = () => true;

/** Install only for the focused Library route, below subsequently opened sheets. */
export function useAndroidLibraryExitConfirmation({
  enabled = true,
  homePath = "/open-project",
  isHome = alwaysHome,
}: {
  enabled?: boolean;
  homePath?: "/open-project" | "/viewer";
  isHome?: () => boolean;
} = {}): void {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const pathname = usePathname();
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android" || !enabled || pathname !== homePath) return;
      let disposed = false;
      let pending = false;
      const eligible = () =>
        !disposed &&
        isHome() &&
        AppState.currentState === "active" &&
        navigation.isFocused() &&
        !navigation.canGoBack();
      const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
        if (!eligible()) return false;
        if (pending) return true;
        pending = true;
        const cancel = () => {
          pending = false;
        };
        Alert.alert(
          t("productHelp.exitTitle"),
          t("productHelp.exitMessage"),
          [
            { text: t("common.actions.cancel"), style: "cancel", onPress: cancel },
            {
              text: t("productHelp.exit"),
              onPress: () => {
                if (!pending) return;
                pending = false;
                if (eligible()) BackHandler.exitApp();
              },
            },
          ],
          { cancelable: true, onDismiss: cancel },
        );
        return true;
      });
      return () => {
        disposed = true;
        pending = false;
        subscription.remove();
      };
    }, [navigation, pathname, enabled, homePath, isHome, t]),
  );
}
