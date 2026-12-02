import { lazy, Suspense } from "react";

const CloudSubscription = lazy(() => import("./subscription-panel"));

/** Web and desktop: the Cloud subscription section. */
export function CloudSubscriptionSlot() {
  return (
    <Suspense fallback={null}>
      <CloudSubscription />
    </Suspense>
  );
}
