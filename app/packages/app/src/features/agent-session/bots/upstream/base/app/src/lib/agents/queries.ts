// Stands in for the web Bot reads. The shared rules need only the Bot's type.
import type { Bot } from "../api/generated/model";

/** One Bot on the person's roster, as the API returns it. */
export type AgentProfile = Bot;
