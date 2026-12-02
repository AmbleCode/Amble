import { useUpgrade } from "@/features/account-billing/subscriptions";
import { CloudSubscriptionSection } from "./subscription";

/** Binds the account checkout owner to the Cloud subscription surface. */
export default function CloudSubscriptionPanel() {
  const upgrade = useUpgrade();
  return <CloudSubscriptionSection upgrade={upgrade} />;
}
