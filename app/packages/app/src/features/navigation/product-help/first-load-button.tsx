import { useCallback, useEffect, useSyncExternalStore } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Button } from "@/components/ui/button";
import type { FirstLoadWalkthroughOffer } from "./first-load";
import { getFirstLoadWalkthroughOffer } from "./first-load-owner";

const serverSnapshot = () => false;

export function FirstLoadWalkthroughButton({
  onOpen,
  active = true,
  centered = false,
  offer = getFirstLoadWalkthroughOffer(),
}: {
  onOpen(): void;
  active?: boolean;
  centered?: boolean;
  offer?: FirstLoadWalkthroughOffer;
}) {
  const { t } = useTranslation();
  const parentActive = useRetainedPanelActive();
  const enabled = active && parentActive;
  const visible = useSyncExternalStore(offer.subscribe, offer.getSnapshot, serverSnapshot);
  useEffect(() => {
    if (enabled) void offer.initialize();
  }, [enabled, offer]);
  const open = useCallback(() => {
    if (!enabled || !offer.getSnapshot()) return;
    offer.dismiss();
    onOpen();
  }, [enabled, offer, onOpen]);
  if (!enabled || !visible) return null;
  return (
    <View style={[styles.row, centered && styles.centered]}>
      <Button variant="outline" size="md" testID="first-load-walkthrough" onPress={open}>
        {t("productHelp.offer")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create(() => ({
  row: { alignItems: "flex-start" },
  centered: { alignItems: "center" },
}));
