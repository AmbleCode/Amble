// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Compatibility exports for upstream consumers; product artwork is owned by the branding feature.
import { AmbleLogo } from "@/features/navigation/branding/logo";

export { AmbleLogo as PaseoLogo };

// Amble has no wordmark lockup, so the lockup is the square mark.
export const AMBLE_LOCKUP_HEIGHT = 144;
export const AMBLE_LOCKUP_STROKE_WIDTH = 12.49;

export function AmbleLockup({ height = 22, color }: { height?: number; color?: string }) {
  return <AmbleLogo size={height} color={color} />;
}
