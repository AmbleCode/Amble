import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/utils/open-external-url";

/** The terms of Amble's own code. Third-party code keeps its own, listed beside this link. */
export const AMBLE_LICENSE_URL = "https://polyformproject.org/licenses/shield/1.0.0";

export function AmbleLicenseLink() {
  const { t } = useTranslation();
  const open = useCallback(() => void openExternalUrl(AMBLE_LICENSE_URL), []);
  return (
    <Button
      variant="ghost"
      size="sm"
      accessibilityRole="link"
      testID="open-amble-license"
      onPress={open}
    >
      {t("phoneAudit.legal.amble")}
    </Button>
  );
}
