// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { MenuHeader } from "@/components/headers/menu-header";
import { LibraryScreen } from "@/features/navigation/library";

/**
 * `/open-project` is the Projects destination. The route composes the chrome
 * (menu header and desktop agent-list panel) and delegates the Projects
 * body to the feature entry point, which reads the existing sidebar projection.
 *
 * It deliberately does not open the desktop agent list. The panel store already
 * defaults a fresh session open on desktop and persists the user's choice, so a route
 * mount must not override an explicit collapse; the menu toggle reopens it.
 */
export function OpenProjectScreen() {
  const { t } = useTranslation();
  return (
    <View style={styles.container}>
      <MenuHeader borderless compactTitle={t("sidebar.actions.library")} />
      <LibraryScreen />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface0,
    userSelect: "none",
  },
}));
