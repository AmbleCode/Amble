import { ballSeedColors, parseBallChoice, type BallColors } from "../pets/look/bot-look";
import type { BotExtras } from "./model";

/** A team's ball: the one the person picked, else one seeded by the project. */
export function teamColors(extras: Pick<BotExtras, "teamColors">, projectId: string): BallColors {
  return parseBallChoice(extras.teamColors?.[projectId]) ?? ballSeedColors(projectId);
}
