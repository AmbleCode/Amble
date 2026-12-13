import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsPlainRows } from "@/components/settings/plain-rows";
import type { CloudComputersSettingsProps } from "@/features/cloud/cloud-workspaces";
import { useAccountSignedInState } from "@/features/account-billing/account/session-ui/index";

export { isAmbleCloudAvailable, isAmbleCloudPurchaseAvailable } from "./availability";

// Availability is also read by shared error copy. Keep both instance and
// subscription UI behind the page lifecycle, avoiding an eager feature cycle.
const SettingsPage = lazy(() => import("./settings-page"));
const checking = <CheckingCloud />;

/** The page can take a while to arrive; it never sits blank. */
function CheckingCloud() {
  const { t } = useTranslation();
  return (
    <SettingsSection title={t("ambleCloud.title")}>
      <SettingsPlainRows>
        <SettingsRow label={t("ambleCloud.subscriptionLoading")} testID="amble-cloud-checking" />
      </SettingsPlainRows>
    </SettingsSection>
  );
}

/**
 * Account entry point; instance lifecycle and authority belong to cloud-workspaces and the
 * purchase to the account checkout owner (`features/account-billing/subscriptions`).
 *
 * Cloud computers and the subscription belong to a signed-in account; bring your own cloud
 * does not. A signed-out device keeps this route and sees only bring your own cloud plus a
 * sign-in note. While the first account read is in flight the page says it is checking
 * instead of treating it as signed out.
 */
export function AmbleCloudSettingsPage(props: CloudComputersSettingsProps) {
  const account = useAccountSignedInState();
  // Signed-out devices still reach bring your own cloud; the page omits the hosted controls.
  if (account === "unknown") return checking;
  return (
    <Suspense fallback={checking}>
      <SettingsPage {...props} />
    </Suspense>
  );
}
