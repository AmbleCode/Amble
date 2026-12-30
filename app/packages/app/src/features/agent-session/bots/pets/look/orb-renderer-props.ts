export interface OrbRendererProps {
  /** Two to four hex colours. */
  colors: readonly string[];
  size: number;
  /** False draws one still frame and runs nothing. */
  animated: boolean;
  /** Seconds of orb time shown while still, so a still orb has a pleasing shape. */
  stillTime?: number;
  /** Faster while a Bot is working. */
  speed?: number;
}

/** The still frame every orb shows when it is not moving. */
export const ORB_STILL_TIME = 7.3;
