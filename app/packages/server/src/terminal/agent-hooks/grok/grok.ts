// Adapted from Herdr v0.9.5 src/integration/targets.rs (install_grok) and
// src/integration/assets/grok/herdr-agent-state.{sh,ps1} (Apache-2.0, see
// ../../agent-detection/herdr/NOTICE.md). Modified by Amble Contributors:
// reports terminal activity through Amble's hooks command instead of a
// session-identity socket report, and keeps the self-contained hooks/*.json
// layout under ~/.grok/hooks (or GROK_HOME/hooks).
import {
  buildAgentHookShellCommand,
  type AgentHookActivityState,
  type AgentHookEventDefinition,
  type AgentHookProvider,
} from "../agent-hook-installer.js";

const GROK_EVENT_STATES: Record<string, AgentHookActivityState> = {
  UserPromptSubmit: "running",
  PreToolUse: "running",
  PostToolUse: "running",
  PermissionRequest: "needs-input",
  Stop: "idle",
  StopFailure: "idle",
  SessionEnd: "idle",
};

const GROK_EVENTS: AgentHookEventDefinition[] = [
  { event: "UserPromptSubmit" },
  { event: "PreToolUse" },
  { event: "PostToolUse" },
  { event: "PermissionRequest" },
  { event: "Stop" },
  { event: "StopFailure" },
  { event: "SessionEnd" },
  { event: "Notification" },
];

const GROK_HOOK_CONFIG_SOURCE =
  JSON.stringify(
    {
      hooks: Object.fromEntries(
        GROK_EVENTS.map((event) => [
          event.event,
          [
            {
              matcher: "",
              hooks: [
                {
                  type: "command",
                  command: buildAgentHookShellCommand({ id: "grok" }, event),
                  timeout: 10,
                },
              ],
            },
          ],
        ]),
      ),
    },
    null,
    2,
  ) + "\n";

export const grokAgentHookProvider: AgentHookProvider = {
  id: "grok",
  events: GROK_EVENTS,
  install: {
    kind: "plugin-file",
    configDir: ".grok",
    configFile: "hooks/paseo-terminal-activity.json",
    configDirEnvOverride: "GROK_HOME",
    hookMarker: "hooks grok",
    source: GROK_HOOK_CONFIG_SOURCE,
  },
  async resolveActivity({ event, input }) {
    if (event === "Notification") {
      return resolveNotificationActivity(input);
    }
    return GROK_EVENT_STATES[event] ?? null;
  },
};

async function resolveNotificationActivity(input: {
  isTTY?: boolean;
  read(): Promise<string | null>;
}): Promise<AgentHookActivityState | null> {
  const raw = input.isTTY ? null : await input.read();
  if (!raw) return null;
  try {
    const notification = JSON.parse(raw) as unknown;
    if (!notification || typeof notification !== "object") return null;
    const notificationType = (notification as { notification_type?: unknown }).notification_type;
    if (notificationType === "idle_prompt" || notificationType === "permission_prompt") {
      return "needs-input";
    }
  } catch {
    return null;
  }
  return null;
}
