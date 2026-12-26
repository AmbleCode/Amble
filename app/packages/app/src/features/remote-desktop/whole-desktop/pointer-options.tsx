import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu";
import { hostSupportsPointerMode, type StreamPointerMode } from "@getpaseo/protocol/remote-desktop";
import { CAPTURE_RELEASE_SHORTCUT, type CapturedMouseState } from "./captured-mouse";
import { styles } from "./styles";

/**
 * Captured mouse, pen and touch choices. An item appears only for what the host advertised, so a
 * host that cannot inject a mode never offers it. Both default off.
 */
export function DesktopPointerModeOptions({
  hostModes,
  capturedMouse,
  sendPenTouch,
  setCapturedMouse,
  setSendPenTouch,
}: {
  hostModes: readonly StreamPointerMode[];
  capturedMouse: boolean;
  sendPenTouch: boolean;
  setCapturedMouse(value: boolean): void;
  setSendPenTouch(value: boolean): void;
}) {
  const { t } = useTranslation();
  const toggleCaptured = useCallback(
    () => setCapturedMouse(!capturedMouse),
    [setCapturedMouse, capturedMouse],
  );
  const togglePenTouch = useCallback(
    () => setSendPenTouch(!sendPenTouch),
    [setSendPenTouch, sendPenTouch],
  );
  const hasRelative = hostSupportsPointerMode(hostModes, "relative");
  const hasPenTouch =
    hostSupportsPointerMode(hostModes, "pen") || hostSupportsPointerMode(hostModes, "touch");
  return (
    <>
      {hasRelative && (
        <>
          <DropdownMenuItem selected={capturedMouse} onSelect={toggleCaptured}>
            {t("remoteDesktopPointerModes.capturedMouse.label")}
          </DropdownMenuItem>
          <DropdownMenuLabel>
            {t("remoteDesktopPointerModes.capturedMouse.hint", {
              shortcut: CAPTURE_RELEASE_SHORTCUT.label,
            })}
          </DropdownMenuLabel>
        </>
      )}
      {hasPenTouch && (
        <>
          <DropdownMenuItem selected={sendPenTouch} onSelect={togglePenTouch}>
            {t("remoteDesktopPointerModes.penTouch.label")}
          </DropdownMenuItem>
          <DropdownMenuLabel>{t("remoteDesktopPointerModes.penTouch.hint")}</DropdownMenuLabel>
        </>
      )}
    </>
  );
}

/** The text over the screen: how to start a capture, and how to end it. Null when neither applies. */
export function capturedMouseHintKey(
  state: CapturedMouseState,
): "armed" | "active" | "error" | null {
  if (state.captured) return "active";
  if (state.releasedBy === "error") return "error";
  return state.armed ? "armed" : null;
}

/** On-screen hint for the captured mouse. The release keys are always shown while it is captured. */
export function CapturedMouseHint({ state }: { state: CapturedMouseState }) {
  const { t } = useTranslation();
  const key = capturedMouseHintKey(state);
  if (key === null) return null;
  return (
    <View style={styles.fullscreenHint} pointerEvents="none" testID="desktop-capture-hint">
      <Text style={styles.fullscreenHintText} accessibilityLiveRegion="polite">
        {t(`remoteDesktopPointerModes.capturedMouse.${key}`, {
          shortcut: CAPTURE_RELEASE_SHORTCUT.label,
        })}
      </Text>
    </View>
  );
}
