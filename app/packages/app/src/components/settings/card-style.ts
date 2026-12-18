import { useContext } from "react";
import { StyleSheet } from "react-native-unistyles";
import { settingsStyles } from "@/styles/settings";
import { FlatCardsContext } from "./flat-cards";

/** The frame around a group of settings rows: a card, or nothing where rows are a flat list. */
export function useSettingsCardStyle() {
  return useContext(FlatCardsContext) ? styles.flat : settingsStyles.card;
}

const styles = StyleSheet.create((theme) => ({
  // Hangs by the row's own side padding, so row text lines up with the text around the list.
  flat: {
    marginHorizontal: -theme.spacing[4],
  },
}));
