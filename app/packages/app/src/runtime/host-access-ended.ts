/**
 * Host-sent signals that this device's access ended (revoked, admission denied,
 * re-pair required, credential rejected). The host closes the session with these
 * reasons when it revokes or downgrades a paired device to nothing. A relay may
 * normalize a bare close, so a missing reason is NOT treated as revocation:
 * ordinary sleep, network loss and restarts keep the last granted level. Refusals the
 * client retries (OWNER_ADMISSION_UNAVAILABLE) are deliberately not listed.
 */
const ACCESS_ENDED_REASONS = [
  "OWNER_ACCESS_REVOKED",
  "OWNER_ADMISSION_DENIED",
  "OWNER_CREDENTIAL_DENIED",
  "OWNER_REPAIR_REQUIRED",
  "PAIRED_DEVICE_REVOKED",
  "ACCESS_REVOKED",
];

export function isHostAccessEnded(input: {
  authFailureReason?: string | null;
  disconnectReason?: string | null;
  lastError?: string | null;
}): boolean {
  if (input.authFailureReason) return true;
  const text = `${input.disconnectReason ?? ""} ${input.lastError ?? ""}`.toUpperCase();
  return ACCESS_ENDED_REASONS.some((reason) => text.includes(reason));
}
