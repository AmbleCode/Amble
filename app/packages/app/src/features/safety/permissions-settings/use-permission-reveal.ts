import { useEffect, type RefObject } from "react";
import { Platform, type View } from "react-native";
import { clearSettingsReveal, useSettingsRevealIntent } from "@/screens/settings/settings-reveal";
import { isPermissionAnchor, PERMISSIONS_SECTION } from "./destination";

/**
 * Brings the requested permission row into view once it has rendered. The row appears only
 * after the computer's settings load, so the lookup retries for about a second.
 */
export function usePermissionReveal(
  serverId: string,
  visible: boolean,
  scope: RefObject<View | null>,
): void {
  const intent = useSettingsRevealIntent();
  const wanted =
    visible &&
    intent?.kind === "host-section" &&
    intent.section === PERMISSIONS_SECTION &&
    intent.serverId === serverId &&
    isPermissionAnchor(intent.anchor);
  useEffect(() => {
    if (!wanted || !intent?.anchor) return;
    // Native has no DOM to search; opening the page is the reveal.
    if (Platform.OS !== "web") {
      clearSettingsReveal(intent.id);
      return;
    }
    let frame = 0;
    let attempts = 0;
    const reveal = () => {
      const node: unknown = scope.current;
      const target =
        node instanceof HTMLElement
          ? node.querySelector<HTMLElement>(`[data-testid="${intent.anchor}"]`)
          : null;
      if (target && target.offsetParent !== null) {
        target.scrollIntoView({ block: "center" });
        target
          .querySelector<HTMLElement>('input, button, [role="switch"], [tabindex]')
          ?.focus({ preventScroll: true });
        clearSettingsReveal(intent.id);
      } else if (attempts++ < 60) {
        frame = requestAnimationFrame(reveal);
      } else {
        clearSettingsReveal(intent.id);
      }
    };
    frame = requestAnimationFrame(reveal);
    return () => cancelAnimationFrame(frame);
  }, [intent, scope, wanted]);
}
