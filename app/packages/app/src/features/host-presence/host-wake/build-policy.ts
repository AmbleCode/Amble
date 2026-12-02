/** Compile-time switch shared by local builds and the Expo entitlement configuration. */
export function isHostWakeEnabled(): boolean {
  return process.env.EXPO_PUBLIC_LYRE_DISABLE_REMOTE_WAKE !== "1";
}
