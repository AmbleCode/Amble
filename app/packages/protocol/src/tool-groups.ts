// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// Kept free of Zod so configuration code can read tool groups without loading the wire schemas.
export const BUILTIN_TOOL_GROUPS = [
  "orchestration",
  "schedules",
  "changeRequests",
  "browser",
  "bots",
  "publishing",
  "remoteDesktop",
  "crossHost",
  "genui",
  "amble",
] as const;

export type BuiltInToolGroup = (typeof BUILTIN_TOOL_GROUPS)[number];

export const DEFAULT_DAEMON_TOOL_GROUPS = {
  orchestration: true,
  schedules: true,
  changeRequests: true,
  browser: false,
  bots: true,
  publishing: true,
  remoteDesktop: true,
  crossHost: true,
  genui: true,
  amble: true,
} as const satisfies Record<BuiltInToolGroup, boolean>;
