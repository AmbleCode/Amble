import {
  PROACTIVITY_AIMS_LINES,
  PROACTIVITY_LOOK_LINES,
  PROACTIVITY_UNSEEN_LINES,
} from "@getpaseo/protocol/bot-proactivity-guidance";

/**
 * How a Bot works when nobody has just asked it for something, for the live Bot prompt. The
 * wording is in `@getpaseo/protocol/bot-proactivity-guidance`, shared with the Bots module in the
 * app; this only puts the pieces in order and says when a look applies (a heartbeat, a schedule or
 * a follow-up).
 */
export const PROACTIVITY_GUIDANCE = [
  ...PROACTIVITY_AIMS_LINES,
  "",
  "When a heartbeat, a schedule or a follow-up wakes you:",
  ...PROACTIVITY_LOOK_LINES,
  "",
  ...PROACTIVITY_UNSEEN_LINES,
].join("\n");
