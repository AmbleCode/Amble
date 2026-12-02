import { showsPreviewSplash, useUpgrade } from "@/features/account-billing/subscriptions";

/**
 * Whether this device shows the branded preview splash.
 *
 * The tier comes from the existing billing owner. When billing is unavailable or the
 * account is signed out, `currentTier` is null and this returns false, so a paid or unknown
 * account never sees branding.
 */
export function usePreviewSplashVisible(): boolean {
  const { currentTier } = useUpgrade();
  return showsPreviewSplash(currentTier);
}
