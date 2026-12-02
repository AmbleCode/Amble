import { View } from "react-native";
import { StatusBadge } from "@/components/ui/status-badge";
import { useAccountUsage } from "@/features/account-billing/account-usage";
import { tierDisplayName } from "./tier-label";

/**
 * The signed-in account's verified plan, sharing Hosted usage's identity/generation
 * query on every platform. Missing, failed and foreign-account reads claim no tier.
 */
export function AccountSubscriptionSummary({
  accountIdentity,
}: {
  accountIdentity: string | null;
}) {
  const query = useAccountUsage(accountIdentity);
  const label =
    accountIdentity && !query.isError && query.data?.userId === accountIdentity
      ? tierDisplayName(query.data.tier)
      : null;
  if (!label) return null;
  return (
    <View testID="account-subscription" accessibilityLabel={`Subscription: ${label}`}>
      <View testID="account-subscription-tier">
        <StatusBadge label={label} />
      </View>
    </View>
  );
}
