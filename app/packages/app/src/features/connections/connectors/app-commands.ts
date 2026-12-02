import type { ConnectorAgentApp, ConnectorAgentAppLaunch } from "@getpaseo/protocol/connectors";
import { CONNECTOR_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { CLIENT_SLASH_COMMANDS } from "@/client-slash-commands";

/**
 * One slash command per app connected on the agent's computer (ADR-0333). Sending it is an
 * ordinary prompt that names the app's own MCP server; it adds no execution path, approval or
 * tool. Approach adapted from the idea in neunzig-zehn/paseo-composio (MIT); no code copied.
 */
export interface AppCommand {
  /** Without the leading slash. */
  name: string;
  connectorId: string;
  appName: string;
  launch: Exclude<ConnectorAgentAppLaunch, "unsupported">;
}

const COMMAND_NAME = /^[a-z][a-z0-9-]*$/;
/** Names the composer treats as provider controls even when a provider does not list them. */
const PROVIDER_CONTROLS = ["goal", "compact"];

/** Every built-in name and alias on every platform, so a command never depends on the device. */
export function builtInCommandNames(): string[] {
  const names: string[] = [];
  for (const command of CLIENT_SLASH_COMMANDS) names.push(command.name, ...command.aliases);
  return names;
}

export function managedServerName(connectorId: string): string {
  return `amble-connector-${connectorId}`;
}

/**
 * Commands for the apps this agent could use. A built-in, plugin or provider command keeps its
 * name: the app falls back to `<id>-app`, and gets no command when that is taken too. Apps the
 * agent can never receive (`unsupported`) get none.
 */
export function buildAppCommands(input: {
  apps: readonly ConnectorAgentApp[];
  reserved: Iterable<string>;
}): AppCommand[] {
  const claimed = new Set<string>([...PROVIDER_CONTROLS, ...input.reserved]);
  // An app's own id is never another app's fallback name.
  const ids = new Set(input.apps.map((app) => app.connectorId));
  const commands: AppCommand[] = [];
  const apps = [...input.apps].sort((left, right) =>
    left.connectorId.localeCompare(right.connectorId),
  );
  for (const app of apps) {
    const launch = app.launch;
    if (launch === "unsupported") continue;
    const name = [app.connectorId, `${app.connectorId}-app`].find(
      (candidate) =>
        COMMAND_NAME.test(candidate) &&
        !claimed.has(candidate) &&
        (candidate === app.connectorId || !ids.has(candidate)),
    );
    if (!name) continue;
    claimed.add(name);
    commands.push({ name, connectorId: app.connectorId, appName: app.name, launch });
  }
  return commands.sort((left, right) => left.name.localeCompare(right.name));
}

const COMMAND_TEXT = /^\s*\/([a-z][a-z0-9-]*)(?:\s+([\s\S]*))?$/u;

/** The app command a composer text starts with, and the person's request after it. */
export function matchAppCommand(
  text: string,
  commands: readonly AppCommand[],
): { command: AppCommand; request: string } | null {
  const match = COMMAND_TEXT.exec(text);
  if (!match) return null;
  const command = commands.find((candidate) => candidate.name === match[1]);
  return command ? { command, request: (match[2] ?? "").trim() } : null;
}

/** The prompt the agent receives. Agents read English instructions; the request is the person's. */
export function appCommandPrompt(command: AppCommand, request: string): string {
  const task = request || `Show me what you can do with my ${command.appName}.`;
  return [
    `Use my ${command.appName} app for this, through the tools of the \`${managedServerName(command.connectorId)}\` MCP server on this computer.`,
    `If those tools are not available to you, tell me so instead of using another service.`,
    "",
    task,
  ].join("\n");
}

/** Why a command cannot be sent yet, as a diagnostic code; null when it can. */
export function appCommandRefusal(command: AppCommand): string | null {
  if (command.launch === "reload") return CONNECTOR_DIAGNOSTIC_CODES.APP_RELOAD_REQUIRED;
  if (command.launch === "not-running") return CONNECTOR_DIAGNOSTIC_CODES.APP_NOT_RUNNING;
  return null;
}

/** Resource key for the menu description of each state. */
export function appCommandDescriptionKey(command: AppCommand): string {
  if (command.launch === "reload") return "appCommandReload";
  if (command.launch === "not-running") return "appCommandNotRunning";
  return "appCommandReady";
}

/** Resource key for the refusal shown in the composer. */
export function appCommandRefusalKey(code: string): string {
  return code === CONNECTOR_DIAGNOSTIC_CODES.APP_RELOAD_REQUIRED
    ? "appCommandReloadError"
    : "appCommandNotRunningError";
}
