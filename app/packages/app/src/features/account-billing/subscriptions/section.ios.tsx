import type { ReactNode } from "react";
import { areInAppSubscriptionsEnabled } from "./availability";
import { SubscriptionSection as NativeSubscriptionSection } from "./section.native";

/** A review build can omit the entire account/store lifecycle through the shared switch. */
export function SubscriptionSection(
  props: { onSignIn?: () => void; summary?: ReactNode; onVerifiedStatus?: () => void } = {},
) {
  return areInAppSubscriptionsEnabled() ? <NativeSubscriptionSection {...props} /> : null;
}
