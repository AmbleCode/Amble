import type { SvgPicture } from "./picture-source";

export interface SvgPictureViewProps {
  picture: SvgPicture;
  /** The fence as written, for copying the reply around the picture. */
  source: string;
  label: string;
  onError: () => void;
}

/** Tall drawings are scaled to this, as in Hermes. */
export const MAX_PICTURE_HEIGHT = 360;
