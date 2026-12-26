// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { MenuHeader } from "@/components/headers/menu-header";
import { LibraryScreen } from "@/features/navigation/library";
import { StartTiles, useHasNoProjects } from "@/features/navigation/start-screen";

/**
 * `/open-project` is the Projects destination. The route composes the chrome
 * (menu header and desktop agent-list panel) and shows the start tiles while there
 * are no projects, and the Library once there is one.
 *
 * It deliberately does not open the desktop agent list. The panel store already
 * defaults a fresh session open on desktop and persists the user's choice, so a route
 * mount must not override an explicit collapse; the menu toggle reopens it.
 */
export function OpenProjectScreen() {
  const { t } = useTranslation();
  const hasNoProjects = useHasNoProjects();
  return (
    <View style={styles.container}>
      <MenuHeader borderless compactTitle={t("sidebar.actions.library")} />
      {hasNoProjects ? <StartTiles /> : <LibraryScreen />}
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
