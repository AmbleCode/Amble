import { lazy, Suspense } from "react";

const CloudSubscription = lazy(() => import("./subscription-panel"));

/** Web and desktop: the Cloud plan, as its own section or as the control of the plan step. */
export function CloudSubscriptionSlot({
  placement = "section",
}: {
  placement?: "section" | "step";
}) {
  return (
    <Suspense fallback={null}>
      <CloudSubscription placement={placement} />
    </Suspense>
  );
}
