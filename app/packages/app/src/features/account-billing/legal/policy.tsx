import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { openExternalUrl } from "@/utils/open-external-url";

/**
 * The authoritative first-party policy, served from the marketing site. The
 * native subscription surface prefers the URL from the server catalog; every
 * other surface uses this constant so there is one URL to change.
 */
export const PRIVACY_POLICY_URL = "https://www.amblecode.com/privacy.html";

/** A quiet link that opens the policy in the platform's external opener. */
export function PrivacyPolicyLink({ size }: { size?: "sm" }) {
  const { t } = useTranslation();
  const open = useCallback(() => void openExternalUrl(PRIVACY_POLICY_URL), []);
  return (
    <Button
      variant="ghost"
      size={size}
      accessibilityRole="link"
      testID="open-privacy-policy"
      onPress={open}
    >
      {t("phoneAudit.legal.privacy")}
    </Button>
  );
}
