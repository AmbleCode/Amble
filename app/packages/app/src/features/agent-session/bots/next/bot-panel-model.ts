// Which places outside the settings sidebar this Bot has something in. The sidebar draws a row for
// each in the section it belongs to (`bot-panel.tsx`); Apps and everything set in the sidebar
// itself need no condition here.
import { taskListChat } from "../bot-dock/data";
import type { Dot, DotChat } from "../model";

/** The places that open beside the chat: Memory, Skills, Apps and Activity. */
export type UpkeepThing = "memory" | "skills" | "plugins" | "bot-activity";

export interface BotPlaces {
  routines: boolean;
  activity: boolean;
  memory: boolean;
  skills: boolean;
}

/**
 * Routines and Activity need a chat sent on a computer (that is where its schedules and check-ins
 * are read); Memory needs the Bot to remember or learn; Skills needs it to learn, since a Bot's
 * skills change when it proposes one and the person decides.
 */
export function botPlaces({ dot, chats }: { dot: Dot; chats: readonly DotChat[] }): BotPlaces {
  const sent = taskListChat(chats, dot.id, null) !== null;
  const learns = dot.policy?.learning === true;
  return {
    routines: sent,
    activity: sent,
    memory: dot.policy?.memory === true || learns,
    skills: learns,
  };
}
