export const AGE_ACCESS_STATES = [
  "checking",
  "ready",
  "not-required",
  "unsupported-os",
  "parental-consent-required",
  "adult-acknowledgement-required",
  "pending",
  "denied",
  "verification-required",
  "unavailable",
] as const;

export type AgeAccessState = (typeof AGE_ACCESS_STATES)[number];

/** Apple age data stays inside the native owner; the renderer gets access state only. */
export interface AgeAssuranceBridge {
  checkAccess(): Promise<{ status: string }>;
  requestConsent(): Promise<{ status: string }>;
  /**
   * Eligibility only, with no UI and no saved state. It can answer while the app is not in
   * front, and anything but a clear exemption is not permission.
   */
  checkBackgroundAccess?(): Promise<{ status: string }>;
  subscribe?(callback: () => void): () => void;
}

export function permitsAgeAccess(state: AgeAccessState): boolean {
  return state === "ready" || state === "not-required" || state === "unsupported-os";
}

export function parseAgeAccessState(value: unknown): AgeAccessState {
  if (!value || typeof value !== "object" || !("status" in value)) return "unavailable";
  return AGE_ACCESS_STATES.find((state) => state === value.status) ?? "unavailable";
}
