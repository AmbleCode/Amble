// Showing a Bot's computer beside its own chat: whether the Bot has a browser to show, which
// workspace browser a device Bot uses, how the pane opens and closes, and the lookups "open the
// agent's browser" reads. One owner for the current and the new layout, so both open the same
// Computer pane the same way.
import { useCallback, useEffect, useState } from "react";
import { setComputerBinding } from "../actions";
import type { BotsConversationSelection } from "../conversation-panel";
import { dotsRepository } from "../device-store";
import { supportsBotsLiveBrowser } from "../host-capabilities";
import type { DotsSnapshot } from "../repository";
import { botsDeviceBrowsers } from "./adapters";
import type { OpenAgentBrowserPorts } from "./open-agent-browser";
import { resolveDotComputerServerId } from "./resolve-computer";

export function botsBrowserAvailable(
  data: DotsSnapshot["data"],
  dotId: string,
  target: BotsConversationSelection["target"],
): boolean {
  const binding = data.dots.find((row) => row.id === dotId)?.computerBinding;
  const source = binding?.source;
  return Boolean(
    target?.kind === "agent" &&
    binding?.workspaceId &&
    (source?.kind === "device-browser" ||
      (source?.kind === "host-browser" && supportsBotsLiveBrowser(binding.serverId))),
  );
}

export function deviceBrowserFor(
  dot: DotsSnapshot["data"]["dots"][number] | undefined,
): { browserId: string; serverId: string; workspaceId: string } | undefined {
  const binding = dot?.computerBinding;
  if (!binding?.workspaceId || binding.source?.kind !== "device-browser") return undefined;
  return {
    browserId: binding.source.browserId,
    serverId: binding.serverId,
    workspaceId: binding.workspaceId,
  };
}

/** Opens the bot's browser beside its own chat; it never takes the person to the workspace. */
export function useBotsBrowserView(
  selection: { dotId: string; draftId: string } | null,
  /** A page shown beside the chat; it and the Computer pane take turns on that side. */
  page?: { open: boolean; close(): void },
) {
  const [browserDotId, setBrowserDotId] = useState<string | null>(null);
  useEffect(() => {
    setBrowserDotId(null);
  }, [selection?.draftId]);
  const pageOpen = page?.open ?? false;
  const closePage = page?.close;
  useEffect(() => {
    if (pageOpen) setBrowserDotId(null);
  }, [pageOpen]);
  const toggle = useCallback(
    (dotId: string) => {
      closePage?.();
      // Always a side panel in this chat: the live view where the host has one, otherwise the
      // workspace's browser itself. Opening it never navigates away from the Bots tab. Callers only
      // offer it when the bot has a browser or a terminal.
      setBrowserDotId((current) => (current === dotId ? null : dotId));
    },
    [closePage],
  );
  const close = useCallback(() => setBrowserDotId(null), []);
  const show = useCallback(
    (dotId: string) => {
      closePage?.();
      setBrowserDotId(dotId);
    },
    [closePage],
  );
  return { open: browserDotId === selection?.dotId, toggle, show, close };
}

/** The lookups "open the agent's browser" needs for one chat; each reads the latest saved data. */
export function agentBrowserPorts(
  dotId: string,
  draftId: string,
): Omit<OpenAgentBrowserPorts, "showBrowser"> {
  const data = () => dotsRepository.getSnapshot().data;
  const dot = () => data().dots.find((row) => row.id === dotId);
  return {
    savedBinding: () => dot()?.computerBinding ?? null,
    runningServerId: () => resolveDotComputerServerId(dot() ?? null, data().chats, data().runsOn),
    chatWorkspaceId: () => data().chats.find((row) => row.draftId === draftId)?.workspaceId ?? null,
    browsers: botsDeviceBrowsers,
    saveBinding: (binding) =>
      dotsRepository.change((current) => setComputerBinding(current, dotId, binding)),
  };
}
