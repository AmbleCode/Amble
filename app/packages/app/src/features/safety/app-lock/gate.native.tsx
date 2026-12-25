import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, BackHandler, Modal, Platform, View } from "react-native";
import LockKeyhole from "lucide-react-native/icons/lock-keyhole";
import { AppearanceText as Text } from "@/appearance/text";
import { useTranslation } from "react-i18next";
import { FullWindowOverlay } from "react-native-screens";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { Theme } from "@/styles/theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Button } from "@/components/ui/button";
import { appLock } from "./app-lock";

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const foregroundMutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const ThemedLockKeyhole = withUnistyles(LockKeyhole);
const foregroundColorMapping = (theme: Theme) => ({ color: theme.colors.foreground });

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
      <SafeAreaView style={styles.safeArea}>
        {state.locked ? (
          <View style={styles.content}>
            <View style={styles.mark} accessible={false} importantForAccessibility="no">
              <ThemedLockKeyhole size={24} uniProps={foregroundColorMapping} />
            </View>
            <Text style={styles.title} accessibilityRole="header">
              {t("phone.lock.locked")}
            </Text>
            <Button
              onPress={unlock}
              disabled={state.authenticating}
              loading={state.authenticating}
              style={styles.unlock}
              testID="app-lock-unlock"
            >
              {t("phone.lock.unlock")}
            </Button>
          </View>
        ) : !state.loaded ? (
          <ThemedLoadingSpinner uniProps={foregroundMutedColorMapping} />
        ) : null}
      </SafeAreaView>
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
    backgroundColor: theme.colors.surface0,
  },
  safeArea: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: theme.spacing[6],
  },
  content: {
    width: "100%",
    maxWidth: 280,
    alignItems: "center",
    gap: theme.spacing[4],
  },
  mark: {
    width: 56,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    backgroundColor: theme.colors.surface2,
  },
  title: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.semibold,
    textAlign: "center",
  },
  unlock: {
    alignSelf: "stretch",
    minHeight: 44,
  },
}));
