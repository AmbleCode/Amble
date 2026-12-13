import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, BackHandler, Modal, Platform, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { FullWindowOverlay } from "react-native-screens";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { appLock } from "./app-lock";

/**
 * Covers Amble while it is locked. The app stays mounted underneath, so chats, drafts and
 * anything a picker returns are still there after unlocking.
 */
export function AppLockGate() {
  const { t } = useTranslation();
  const state = useSyncExternalStore(appLock.subscribe, appLock.getState);
  // iOS keeps a picture of the app for the switcher; cover it while inactive.
  const [obscured, setObscured] = useState(false);

  const unlock = useCallback(() => {
    void appLock.unlock(t("phone.lock.unlockReason"));
  }, [t]);

  useEffect(() => {
    void appLock.load().then(unlock);
    const subscription = AppState.addEventListener("change", (next) => {
      setObscured(next !== "active");
      if (next === "background") appLock.enteredBackground();
      if (next === "active") {
        const wasLocked = appLock.getState().locked;
        appLock.becameActive();
        // Ask once when the lock engages; a cancelled prompt waits for the button.
        if (!wasLocked && appLock.getState().locked) unlock();
      }
    });
    return () => subscription.remove();
  }, [unlock]);

  // The system prompt also makes the app inactive; that is not a trip to the switcher.
  const hidden = state.enabled && obscured && !state.authenticating;
  const covered = !state.loaded || state.locked || hidden;
  if (!covered) return null;

  const cover = (
    <View style={styles.cover} testID="app-lock-cover" accessibilityViewIsModal>
      {state.locked ? (
        <>
          <Text style={styles.title}>{t("phone.lock.locked")}</Text>
          <Button onPress={unlock} disabled={state.authenticating} testID="app-lock-unlock">
            {t("phone.lock.unlock")}
          </Button>
        </>
      ) : null}
    </View>
  );
  // Both sit above sheets and dialogs that are already open.
  if (Platform.OS === "ios") return <FullWindowOverlay>{cover}</FullWindowOverlay>;
  return (
    <Modal visible statusBarTranslucent navigationBarTranslucent onRequestClose={leaveApp}>
      {cover}
    </Modal>
  );
}

function leaveApp() {
  BackHandler.exitApp();
}

const styles = StyleSheet.create((theme) => ({
  cover: {
    ...StyleSheet.absoluteFillObject,
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[4],
    padding: theme.spacing[6],
    backgroundColor: theme.colors.surface0,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    textAlign: "center",
  },
}));
