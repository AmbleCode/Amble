import { z } from "zod";
import { MIN_DESKTOP_ZOOM, MAX_DESKTOP_ZOOM } from "../zoom";
import { TrackpadSensitivitySchema } from "../trackpad-sensitivity/model";

export const DesktopViewingPreferenceSchema = z.strictObject({
  fit: z.enum(["cover", "contain"]),
  zoom: z.number().min(MIN_DESKTOP_ZOOM).max(MAX_DESKTOP_ZOOM),
  pointerMode: z.enum(["direct", "trackpad"]),
  trackpadSensitivity: TrackpadSensitivitySchema.catch("normal").default("normal"),
  captureSystemShortcuts: z.boolean().default(false),
  swapMouseButtons: z.boolean().default(false),
  reverseScrolling: z.boolean().default(false),
  /** Captured mouse: the screen takes the pointer and sends relative movement. Off until chosen. */
  capturedMouse: z.boolean().default(false),
  /** Send a pen as a pen and, in direct touch mode, fingers as touch. Off until chosen. */
  sendPenTouch: z.boolean().default(false),
  preferModernCodecs: z.boolean().default(false),
  sendGamepad: z.boolean().default(false),
  showStats: z.boolean(),
  showCompactStats: z.boolean().default(false),
  showKeyboardTools: z.boolean().default(false),
  showWarnings: z.boolean(),
  showLocalCursor: z.boolean(),
  muteWhenInactive: z.boolean(),
  audioMuted: z.boolean(),
  /** What the viewer asks of the host's audio encoder; "default" changes nothing. */
  audioQuality: z
    .enum(["default", "stereo", "high", "highest"])
    .catch("default")
    .default("default"),
});
export type DesktopViewingPreference = z.infer<typeof DesktopViewingPreferenceSchema>;
export const DEFAULT_DESKTOP_VIEWING: DesktopViewingPreference = {
  fit: "contain",
  zoom: 1,
  pointerMode: "direct",
  trackpadSensitivity: "normal",
  captureSystemShortcuts: false,
  swapMouseButtons: false,
  reverseScrolling: false,
  capturedMouse: false,
  sendPenTouch: false,
  preferModernCodecs: false,
  sendGamepad: false,
  showStats: false,
  showCompactStats: false,
  showKeyboardTools: false,
  showWarnings: true,
  showLocalCursor: false,
  muteWhenInactive: true,
  audioMuted: false,
  audioQuality: "default",
};
