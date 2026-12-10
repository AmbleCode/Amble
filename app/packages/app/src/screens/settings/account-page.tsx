import { useState } from "react";
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
import type { AccountStatus } from "@/desktop/host";
import { AccountSection, AccountDeletionSection } from "@/features/account-billing/account";
import { AccountSubscriptionSummary } from "@/features/account-billing/subscriptions";
import { TeamSection } from "@/features/account-billing/organizations";

/**
 * The app Settings Account destination: identity, sign-in, computer pairing, team and deletion.
 * Plans, invoices, cancellation, referrals and Hosted usage moved to Settings > Billing
 * (`billing-page.tsx`); the Account card keeps only the plan badge as a pointer.
 *
 * `AccountSection` owns the single truthful availability/local-use notice (configured,
 * unconfigured, unsupported/no-bridge via an explicit `unavailable` phase, or a failure).
 * iOS omits the plan badge while in-app subscriptions are disabled for App Review.
 */
function accountSubscription(status: AccountStatus) {
  return <AccountSubscriptionSummary key={status.userId} accountIdentity={status.userId} />;
}

export function AccountSettingsPage() {
  const subscriptionsEnabled = areInAppSubscriptionsEnabled();
  const [account, setAccount] = useState<AccountStatus | null>(null);
  const accountIdentity = account?.phase === "connected" ? account.userId : null;

  return (
    <>
      {/* The page chrome already names "Account"; the section heading would name
          the same destination twice. */}
      <AccountSection
        onStatusChange={setAccount}
        heading={false}
        renderIdentityDetail={subscriptionsEnabled ? accountSubscription : undefined}
      />
      {accountIdentity ? <TeamSection key={accountIdentity} userId={accountIdentity} /> : null}
      <AccountDeletionSection accountIdentity={accountIdentity} />
    </>
  );
}
