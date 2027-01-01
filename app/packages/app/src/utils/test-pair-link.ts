/**
 * Local-only test pairing for development builds. Start Metro with
 * `EXPO_PUBLIC_AMBLE_TEST_PAIR_LINK` set to a fresh `amble://pair#offer=` link from your
 * own host and the phone build enrolls through the normal pairing path. Release
 * bundles have `__DEV__` false, so the link is never read there.
 */
export function readTestPairLink(): string | null {
  if (!__DEV__) return null;
  const value = process.env.EXPO_PUBLIC_AMBLE_TEST_PAIR_LINK?.trim();
  return value && value.includes("#offer=") ? value : null;
}
