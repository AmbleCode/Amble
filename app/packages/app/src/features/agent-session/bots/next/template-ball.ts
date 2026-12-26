// Each Bot template has its own ball, so the list is told apart by colour and a Bot made from a
// template starts with the ball its row showed.
import { ballChoiceId, ORB_PALETTES, type BallColors } from "../pets/look/bot-look";
import { BOT_TEMPLATES, type BotTemplate } from "./bot-templates";

/** Palettes in template order, picked so that neighbouring rows never look alike. */
const ORDER = [1, 4, 6, 5, 7, 0, 2, 3];

export function templateBallColors(template: BotTemplate): BallColors {
  const index = Math.max(
    0,
    BOT_TEMPLATES.findIndex((entry) => entry.id === template.id),
  );
  return ORB_PALETTES[ORDER[index % ORDER.length]!]!;
}

/** The saved ball choice of a Bot made from `template`. */
export function templateBallChoice(template: BotTemplate): string {
  return ballChoiceId(templateBallColors(template));
}
