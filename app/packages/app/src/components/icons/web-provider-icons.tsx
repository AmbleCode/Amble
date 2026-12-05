import Svg, { Path } from "react-native-svg";

import { withUnistyles } from "react-native-unistyles";
import type { WebProvider } from "@getpaseo/protocol/store-submission";
import type { Theme } from "@/styles/theme";

// Authentic hosting provider marks rendered from vendored path data.
// Source: Simple Icons 16.31.0 (https://github.com/simple-icons/simple-icons),
// License: CC0-1.0.
// Vercel, Netlify, Railway and Replit are trademarks of their respective
// owners; CC0 grants no trademark rights and these marks imply no endorsement.
// Full notice: legal/third-party-notices.txt (WEB HOSTING BRAND MARKS section).

export interface WebProviderMarkIconProps {
  size?: number;
  color?: string;
}

/** Token color for a provider mark: the surface's normal foreground. */
export const webProviderMarkColorMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
});

export function VercelMarkIcon({ size = 20, color = "currentColor" }: WebProviderMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path fill={color} d="m12 1.608 12 20.784H0Z" />
    </Svg>
  );
}

export function NetlifyMarkIcon({ size = 20, color = "currentColor" }: WebProviderMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M6.49 19.04h-.23L5.13 17.9v-.23l1.73-1.71h1.2l.15.15v1.2L6.5 19.04ZM5.13 6.31V6.1l1.13-1.13h.23L8.2 6.68v1.2l-.15.15h-1.2L5.13 6.31Zm9.96 9.09h-1.65l-.14-.13v-3.83c0-.68-.27-1.2-1.1-1.23-.42 0-.9 0-1.43.02l-.07.08v4.96l-.14.14H8.9l-.13-.14V8.73l.13-.14h3.7a2.6 2.6 0 0 1 2.61 2.6v4.08l-.13.14Zm-8.37-2.44H.14L0 12.82v-1.64l.14-.14h6.58l.14.14v1.64l-.14.14Zm17.14 0h-6.58l-.14-.14v-1.64l.14-.14h6.58l.14.14v1.64l-.14.14ZM11.05 6.55V1.64l.14-.14h1.65l.14.14v4.9l-.14.14h-1.65l-.14-.13Zm0 15.81v-4.9l.14-.14h1.65l.14.13v4.91l-.14.14h-1.65l-.14-.14Z"
      />
    </Svg>
  );
}

export function RailwayMarkIcon({ size = 20, color = "currentColor" }: WebProviderMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M.113 10.27A13.026 13.026 0 0 0 0 11.48h18.23c-.064-.125-.15-.237-.235-.347-3.117-4.027-4.793-3.677-7.19-3.78-.8-.034-1.34-.048-4.524-.048-1.704 0-3.555.005-5.358.01-.234.63-.459 1.24-.567 1.737h9.342v1.216H.113v.002Zm18.26 2.426H.009c.02.326.05.645.094.961h16.955c.754 0 1.179-.429 1.315-.96Zm-17.318 4.28s2.81 6.902 10.93 7.024c4.855 0 9.027-2.883 10.92-7.024H1.056ZM11.988 0C7.5 0 3.593 2.466 1.531 6.108l4.75-.005v-.002c3.71 0 3.849.016 4.573.047l.448.016c1.563.052 3.485.22 4.996 1.364.82.621 2.007 1.99 2.712 2.965.654.902.842 1.94.396 2.934-.408.914-1.289 1.458-2.353 1.458H.391s.099.42.249.886h22.748A12.026 12.026 0 0 0 24 12.005C24 5.377 18.621 0 11.988 0Z"
      />
    </Svg>
  );
}

export function ReplitMarkIcon({ size = 20, color = "currentColor" }: WebProviderMarkIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path
        fill={color}
        d="M2 1.5A1.5 1.5 0 0 1 3.5 0h7A1.5 1.5 0 0 1 12 1.5V8H3.5A1.5 1.5 0 0 1 2 6.5ZM12 8h8.5A1.5 1.5 0 0 1 22 9.5v5a1.5 1.5 0 0 1-1.5 1.5H12ZM2 17.5A1.5 1.5 0 0 1 3.5 16H12v6.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 2 22.5Z"
      />
    </Svg>
  );
}

// Cloudflare, Fly.io and Surge use plain glyphs drawn here: no brand mark is vendored for them.
function plainGlyph(path: string) {
  return function PlainGlyph({ size = 20, color = "currentColor" }: WebProviderMarkIconProps) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
        <Path fill={color} d={path} />
      </Svg>
    );
  };
}

/** A cloud, a paper plane and two waves. */
export const CloudflareGlyphIcon = plainGlyph(
  "M7 19a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 10.5a4.25 4.25 0 0 1-.5 8.5Z",
);
export const FlyGlyphIcon = plainGlyph("M2 11 22 3l-6 18-4.5-7Z");
export const SurgeGlyphIcon = plainGlyph(
  "M2 9q5-5 10 0t10 0v3q-5 5-10 0T2 12Zm0 7q5-5 10 0t10 0v3q-5 5-10 0T2 19Z",
);

const ThemedVercelMarkIcon = withUnistyles(VercelMarkIcon);
const ThemedNetlifyMarkIcon = withUnistyles(NetlifyMarkIcon);
const ThemedRailwayMarkIcon = withUnistyles(RailwayMarkIcon);
const ThemedReplitMarkIcon = withUnistyles(ReplitMarkIcon);
const ThemedCloudflareIcon = withUnistyles(CloudflareGlyphIcon);
const ThemedFlyIcon = withUnistyles(FlyGlyphIcon);
const ThemedSurgeIcon = withUnistyles(SurgeGlyphIcon);

/** The brand mark for each supported web hosting provider. */
export const WEB_PROVIDER_MARK_ICONS = {
  vercel: ThemedVercelMarkIcon,
  netlify: ThemedNetlifyMarkIcon,
  railway: ThemedRailwayMarkIcon,
  replit: ThemedReplitMarkIcon,
  cloudflare: ThemedCloudflareIcon,
  fly: ThemedFlyIcon,
  surge: ThemedSurgeIcon,
} as const satisfies Record<WebProvider, unknown>;
