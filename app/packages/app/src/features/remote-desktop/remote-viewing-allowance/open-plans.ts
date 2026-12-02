let opener: (() => void) | null = null;

/** The shell registers how to reach Settings > Account; returns the unregister function. */
export function registerPlansOpener(open: () => void): () => void {
  opener = open;
  return () => {
    if (opener === open) opener = null;
  };
}

/** Open Settings > Account, where the plan cards live. Starts no purchase. */
export function openPlans(): void {
  if (areInAppSubscriptionsEnabled()) opener?.();
}
import { areInAppSubscriptionsEnabled } from "@/features/account-billing/subscriptions/availability/index";
