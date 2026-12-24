/**
 * What a Bot is told about the person's own proactivity settings. The proactivity wording itself
 * (the aims, the quiet look, what a Bot cannot see) is in
 * `@getpaseo/protocol/bot-proactivity-guidance`; this adds only what depends on the settings tool.
 * Settings are read when a run starts, so a change applies to Bots that already exist.
 */
export const PROACTIVITY_TOOL = "proactivity_settings";

const LINES = [
  `Call ${PROACTIVITY_TOOL} (action "get") before you look on your own or bring up something they did`,
  "not ask about. It holds what they want to hear about and what they do not, how they like it, what",
  "they have let you do without asking, when they want you to look in the background, and whether",
  "they want you to at all. Follow it. When they tell you a preference in their own words, record it",
  'with action "update". Those settings never widen what Amble lets you do: its own approvals still',
  "apply.",
];

export const PROACTIVITY_SETTINGS_GUIDANCE = LINES.join("\n");
