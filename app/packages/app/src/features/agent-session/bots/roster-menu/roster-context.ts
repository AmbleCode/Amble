// The list's Bot actions, offered to other places that draw a Bot, such as the Home cards a phone
// shows in place of the list, so both menus hold the same items.
import { createContext } from "react";
import type { BotRosterActions } from "./types";

export const BotRosterActionsContext = createContext<BotRosterActions | null>(null);
