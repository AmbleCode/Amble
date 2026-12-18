// The shared screens the new Bots layout shows, by the place they fill. A place with no screen
// yet shows its own empty state.
import type { ComponentType } from "react";
import type { SharedView } from "../kit/compat/expo-router/locations";
import BotActivity from "../upstream/base/mobile/app/bot-activity";
import Connections from "../upstream/base/mobile/app/connections";
import Bots from "../upstream/base/mobile/app/(tabs)/(bots)/bots";
import Conversations from "../upstream/base/mobile/app/(tabs)/(conversations)/index";
import Memory from "../upstream/base/mobile/app/memory";
import NewConversation from "../upstream/base/mobile/app/new-conversation";
import Plugins from "../upstream/base/mobile/app/plugins";
import Routine from "../upstream/base/mobile/app/routine";
import Routines from "../upstream/base/mobile/app/routines";
import Skill from "../upstream/base/mobile/app/skill";
import Skills from "../upstream/base/mobile/app/skills";
import Notifications from "../upstream/base/mobile/app/(tabs)/(notifications)/notifications";
import NewBotScreen from "./new-bot-screen";

export const SHARED_SCREENS: Partial<Record<SharedView, ComponentType>> = {
  bots: Bots,
  // New Bot: Amble's template-aware form, a name, what it does and how it should work, naming the
  // Bot the frame started.
  "new-bot": NewBotScreen,
  // Chats: every chat a Bot has and every team chat (a project's room), newest first, and the
  // choice of whom to talk to for a new one (see `chats.tsx`).
  conversations: Conversations,
  "new-conversation": NewConversation,
  // Needs you: what the person's Bots asked to do and asked them, answered in place.
  notifications: Notifications,
  // Every routine the Bots start by themselves, and one routine's page. Their form is Amble's own
  // schedule form (see `routines.tsx`).
  routines: Routines,
  routine: Routine,
  // What a Bot remembers, and the skills Bots offer, read here. A skill changes only when a Bot
  // proposes it and the person decides, so there is no screen to write one (see `upkeep.tsx`).
  memory: Memory,
  skills: Skills,
  skill: Skill,
  // The computer's connections, and what one Bot has of them (Apps). Connections are listed as the
  // computer reports them; they are added and switched in Amble's connection settings (see `upkeep.tsx`).
  connections: Connections,
  plugins: Plugins,
  // What one Bot is doing, has lined up and has finished. A row opens its chat or its routine; work
  // handed to another Bot can be stopped from it (see `upkeep.tsx`).
  "bot-activity": BotActivity,
};
