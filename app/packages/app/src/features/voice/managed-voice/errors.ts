/** Only this exact service diagnostic supplies recovery copy; upstream text stays with its owner. */
export function managedVoiceFailureMessage(error: unknown): string | null {
  const code = error instanceof Error ? error.message : error;
  return code === "VOICE_VERIFICATION_REQUIRED"
    ? "Verify your account in Settings > Account, then retry this recording. Your daily allowance is unchanged. (VOICE_VERIFICATION_REQUIRED)"
    : null;
}
