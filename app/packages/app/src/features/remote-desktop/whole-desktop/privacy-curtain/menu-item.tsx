import { useTranslation } from "react-i18next";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { usePrivacyCurtain } from "./use-privacy-curtain";

/**
 * Session-menu entry for hiding this computer's screen. The state lives in the viewer, not here:
 * the menu unmounts when it closes, and closing a menu must never lift the cover. Renders nothing
 * unless the host advertised the capability, its owner turned the setting on, and this session
 * holds desktop control.
 */
export function PrivacyCurtainMenuItem({
  curtain,
}: {
  curtain: ReturnType<typeof usePrivacyCurtain>;
}) {
  const { t } = useTranslation();
  if (!curtain.offered) return null;
  const label = curtain.feedback
    ? t(`remoteDesktopPrivacyCurtain.${curtain.feedback}`)
    : t(curtain.active ? "remoteDesktopPrivacyCurtain.show" : "remoteDesktopPrivacyCurtain.hide");
  return (
    <DropdownMenuItem
      disabled={curtain.pending}
      onSelect={curtain.toggle}
      testID="privacy-curtain-menu-item"
    >
      {label}
    </DropdownMenuItem>
  );
}
