import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Button } from "@/components/ui/button";
import { isElectronRuntime } from "@/desktop/host";
import { AMBLE_WEBSITE_URL } from "@/features/navigation/branding";
import { openExternalUrl } from "@/utils/open-external-url";

/** Offer connection setup and the desktop download without opening a guide. */
export function LibraryNoComputerActions() {
  const { t } = useTranslation();
  const router = useRouter();
  const getDesktop = useCallback(() => {
    void openExternalUrl(AMBLE_WEBSITE_URL);
  }, []);
  const useThisComputer = useCallback(() => router.push("/settings"), [router]);
  if (isElectronRuntime()) {
    return (
      <Button variant="ghost" onPress={useThisComputer}>
        {t("phoneAudit.common.openSettings")}
      </Button>
    );
  }
  return (
    <Button variant="ghost" onPress={getDesktop} testID="library-get-desktop">
      {t("phoneAudit.common.downloadAmble")}
    </Button>
  );
}
