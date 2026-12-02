import type { PetState } from "./pet-sheet";

/** Animated pets are drawn on the web and desktop renderer; native shows the still character. */
export function AnimatedPet(_props: {
  spritesheetUrl: string;
  state: PetState;
  size: number;
  still?: boolean;
  reducedMotion?: boolean;
  direction?: -1 | 0 | 1;
  readable?: boolean;
}) {
  return null;
}
