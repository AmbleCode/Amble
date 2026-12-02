import { z } from "zod";

export const TrackpadSensitivitySchema = z.enum(["slower", "normal", "faster"]);
export type TrackpadSensitivity = z.infer<typeof TrackpadSensitivitySchema>;

const sensitivityScale: Record<TrackpadSensitivity, number> = {
  slower: 0.5,
  normal: 1,
  faster: 1.5,
};

export function trackpadSensitivityScale(value: TrackpadSensitivity): number {
  return sensitivityScale[value];
}
