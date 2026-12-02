import type { BotsComputerBinding, BotsComputerSource } from "../model";
import type { BotsComputerSourceChoice, BotsComputerTarget } from "./controller";

export interface OpenAgentBrowserPorts {
  /** The bot's saved computer destination, if it has one. */
  savedBinding(): BotsComputerBinding | null;
  /** The computer the bot runs on (its newest chat's host), when no destination is saved. */
  runningServerId(): string | null;
  /** The workspace the bot's current chat runs in. */
  chatWorkspaceId(): string | null;
  /** Browsers open in a workspace, as the Bot's computer settings list them. */
  browsers(target: BotsComputerTarget): readonly BotsComputerSourceChoice[];
  saveBinding(binding: BotsComputerBinding): void;
  /** Shows the browser the bot is controlling (its live view, or the workspace's browser tab). */
  showBrowser(): void;
}

function isBrowser(source: BotsComputerSource | null | undefined): boolean {
  return source?.kind === "device-browser" || source?.kind === "host-browser";
}

/** The browser the bot is using, or null when it has none. Pure lookup: nothing is saved or shown. */
export function findAgentBrowser(
  dotId: string,
  ports: Pick<
    OpenAgentBrowserPorts,
    "savedBinding" | "runningServerId" | "chatWorkspaceId" | "browsers"
  >,
): { binding: BotsComputerBinding; saved: boolean } | null {
  const saved = ports.savedBinding();
  if (saved?.workspaceId && isBrowser(saved.source)) return { binding: saved, saved: true };
  const serverId = saved?.serverId ?? ports.runningServerId();
  const workspaceId = saved?.workspaceId ?? ports.chatWorkspaceId();
  if (!serverId || !workspaceId) return null;
  const choices = ports.browsers({ dotId, binding: { serverId, workspaceId, source: null } });
  const available = choices.filter((choice) => choice.available);
  const pick = available.find((choice) => choice.source.kind === "device-browser") ?? available[0];
  return pick ? { binding: { serverId, workspaceId, source: pick.source }, saved: false } : null;
}

/**
 * "Open the agent's browser": show the browser the bot is controlling, never the computer settings
 * page. A saved browser is shown as is. Otherwise the browser open in the bot's workspace is chosen
 * and remembered. With no browser the pane still opens when the bot has a terminal (its Terminal
 * tab). Returns false, doing nothing, when there is neither; callers hide the control then.
 */
export function openAgentBrowser(
  dotId: string,
  ports: OpenAgentBrowserPorts,
  hasTerminal = false,
): boolean {
  const found = findAgentBrowser(dotId, ports);
  if (found) {
    if (!found.saved) ports.saveBinding(found.binding);
    ports.showBrowser();
    return true;
  }
  if (hasTerminal) {
    ports.showBrowser();
    return true;
  }
  return false;
}
