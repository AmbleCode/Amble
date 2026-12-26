/**
 * Controls an operator may turn off. Each id is stable once published; a new control is added here
 * by an explicit entry, never by a pattern. `requests` are the inbound message types the host
 * refuses while the id is disabled, so hiding a button is not the only barrier.
 */
export const FEATURE_CATALOGUE = [
  {
    id: "devices.pair",
    description:
      "Hides Pair a device and refuses new pairing offers. Devices already paired keep working and can still be managed or removed.",
    requests: ["daemon.get_pairing_offer.request"],
  },
] as const;

export type OperatorFeatureId = (typeof FEATURE_CATALOGUE)[number]["id"];

export const OPERATOR_FEATURE_IDS: readonly OperatorFeatureId[] = FEATURE_CATALOGUE.map(
  (feature) => feature.id,
);

export function featureForRequest(requestType: string): OperatorFeatureId | null {
  for (const feature of FEATURE_CATALOGUE) {
    if ((feature.requests as readonly string[]).includes(requestType)) return feature.id;
  }
  return null;
}
