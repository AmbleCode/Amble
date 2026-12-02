type PurchaseStage = "account-ready" | "access-token" | "prepare-response" | "store-requested";

/** Local opt-in diagnostics: durations and fixed stage names only, never account or receipt data. */
export function purchaseTiming() {
  if (process.env.EXPO_PUBLIC_SUBSCRIPTION_TIMINGS !== "true") return () => {};
  const started = performance.now();
  return (stage: PurchaseStage) => {
    console.info("[Amble subscriptions]", stage, Math.round(performance.now() - started));
  };
}
