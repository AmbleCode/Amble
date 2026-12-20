// Showing a Bot's companion view beside its own chat: the Computer (screen/browser and terminal),
// the workspace Files sidebar, or nothing. One pane at a time, hidden by default, and never a
// navigation to the Workspaces section. `useBotsBrowserView` keeps the original Computer-only
// names (`open`, `toggle`, `show`, `close`) for callers and tests that only open it.
import { useCallback, useEffect, useState } from "react";
import { setComputerBinding } from "../actions";
import type { BotsConversationSelection } from "../conversation-panel";
import { dotsRepository } from "../device-store";
import { supportsBotsLiveBrowser } from "../host-capabilities";
import type { DotsSnapshot } from "../repository";
import { botsDeviceBrowsers } from "./adapters";
import type { BotsCompanionView } from "./companion-view";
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

/** Opens the bot's computer beside its own chat; it never takes the person to the workspace. */
export function useBotsBrowserView(
  selection: { dotId: string; draftId: string } | null,
  /** A page shown beside the chat; it and the Computer pane take turns on that side. */
  page?: { open: boolean; close(): void },
) {
  const [pane, setPane] = useState<{ dotId: string; view: BotsCompanionView } | null>(null);
  useEffect(() => {
    setPane(null);
  }, [selection?.draftId]);
  const pageOpen = page?.open ?? false;
  const closePage = page?.close;
  useEffect(() => {
    if (pageOpen) setPane((current) => (current?.view.kind === "computer" ? null : current));
  }, [pageOpen]);
  const view = selection && pane?.dotId === selection.dotId ? pane.view : null;
  const open = view?.kind === "computer";
  const tab = view?.kind === "computer" ? view.tab : "screen";
  const terminalId = view?.kind === "computer" ? (view.terminalId ?? null) : null;
  const filesOpen = view?.kind === "files";
  const openView = useCallback(
    (dotId: string, next: BotsCompanionView) => {
      closePage?.();
      setPane({ dotId, view: next });
    },
    [closePage],
  );
  const toggle = useCallback(
    (dotId: string) => {
      closePage?.();
      setPane((current) =>
        current?.dotId === dotId && current.view.kind === "computer"
          ? null
          : { dotId, view: { kind: "computer", tab: "screen" } },
      );
    },
    [closePage],
  );
  const show = useCallback(
    (dotId: string) => {
      closePage?.();
      setPane((current) =>
        current?.dotId === dotId && current.view.kind === "computer"
          ? current
          : { dotId, view: { kind: "computer", tab: "screen" } },
      );
    },
    [closePage],
  );
  const toggleFiles = useCallback(
    (dotId: string) => {
      closePage?.();
      setPane((current) =>
        current?.dotId === dotId && current.view.kind === "files"
          ? null
          : { dotId, view: { kind: "files" } },
      );
    },
    [closePage],
  );
  const showFiles = useCallback(
    (dotId: string) => {
      closePage?.();
      setPane({ dotId, view: { kind: "files" } });
    },
    [closePage],
  );
  const close = useCallback(() => setPane(null), []);
  const setTab = useCallback((next: "screen" | "terminal", nextTerminalId?: string) => {
    setPane((current) =>
      current?.view.kind === "computer"
        ? {
            ...current,
            view: {
              ...current.view,
              tab: next,
              ...(nextTerminalId ? { terminalId: nextTerminalId } : {}),
            },
          }
        : current,
    );
  }, []);
  return {
    open,
    tab,
    terminalId,
    filesOpen,
    /** The current pane when this selection is the one showing it. */
    view,
    openView,
    toggle,
    show,
    toggleFiles,
    showFiles,
    close,
    setTab,
  };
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
