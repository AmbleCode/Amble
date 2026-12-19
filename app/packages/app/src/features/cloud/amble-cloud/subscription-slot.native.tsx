/**
 * iOS and Android: no Cloud purchase UI. Metro resolves this file instead of
 * `subscription-slot.tsx`, so the checkout, price and plan code are not in the native bundle.
 */
export function CloudSubscriptionSlot(_props: { placement?: string }): null {
  return null;
}
