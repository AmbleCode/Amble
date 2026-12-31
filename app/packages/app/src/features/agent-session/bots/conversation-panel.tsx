import { BotPausedBanner } from "./bot-pause/banner";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Text, View, useWindowDimensions, StyleSheet as RNStyleSheet } from "react-native";
import Animated, { SlideInRight, SlideOutRight } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { useIsCompactFormFactor } from "@/constants/layout";
import { workspaceRef } from "@/workspace/ref";
import { useHostFeature } from "@/runtime/host-features";
import { useBotsFileModal } from "./file-modal";
import { TreeRail } from "@/components/tree-rail";
import { createLiveBrowserPorts, BotsComputerPane, getBotCloudDesktopPort } from "./computer";
import { computerPaneRailWidth } from "./computer/live-browser-model";
import { allowBotBrowserAccess } from "./computer/allow-browser-access";
import { useBrowserOnThisDevice } from "./computer/device-browser";
import {
  requestBotDesktop,
  requestBotsComputer,
  requestBotsLiveBrowser,
} from "./host-capabilities";
import { ComposerPurposeProvider } from "@/composer/purpose";
import { SaveMessagesProvider } from "./bot-extras/save-message";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import {
  ComposerEditingScope,
  WorkspaceComposerEditingSessionsProvider,
} from "@/composer/editing-session";
import { ForkHiddenProvider } from "@/hooks/fork-chat-destination";
import { useImportSession } from "@/hooks/use-import-session";
import { AgentConversationPanel } from "@/panels/agent-panel";
import { SubagentOpenerContext, type SubagentOpener } from "@/subagents/opener";
import { HideParentReturnContext } from "@/subagents/parent";
import {
  PaneFocusProvider,
  PaneProvider,
  createPaneFocusContextValue,
  type PaneContextValue,
} from "@/panels/pane-context";
import {
  NewWorkspaceScreen,
  type NewWorkspaceConversationDestination,
} from "@/screens/new-workspace-screen";
import { buildNewWorkspaceDraftKey } from "@/stores/draft-keys";
import type { WorkspaceTabTarget } from "@/workspace-tabs/model";
import { useExecutionLocation } from "@/features/agent-session/execution-location";
import { ApprovalSpeech, ReplySpeechProvider } from "@/features/voice/reply-speech";
import { useVoiceOptional } from "@/contexts/voice-context";
import { BotSettingsToggle } from "./bot-settings-pane";
import type { BotsCompanionView } from "./computer/companion-view";
import { BotsFilesPane } from "./next/companion-files";
import { styles } from "./styles";
import { useBotsSubagentModal } from "./subagent-modal";
import {
  getHostRuntimeStore,
  useHostRuntimeConnectionStatuses,
  useHosts,
} from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";

export interface BotsConversationSelection {
  dotId: string;
  draftId: string;
  serverId: string;
  workspaceId: string | null;
  target: Extract<WorkspaceTabTarget, { kind: "agent" | "draft" }> | null;
}

interface BotsConversationPanelProps {
  headerActions?: ReactNode;
  headerNotice?: ReactNode;
  /** The computer switcher in the header, replacing its plain computer name when there is one to pick. */
  computerSelector?: ReactNode;
  selection: BotsConversationSelection;
  active: boolean;
  isCurrent(): boolean;
  onDestination(destination: NewWorkspaceConversationDestination): void;
  onClose(): void;
  /** Opens one companion view beside this chat; never navigates to the workspace. */
  openCompanion?(view: BotsCompanionView): void;
  openSupportingWorkspace?(open: () => void): void;
  /** A project Coordinator's chat: the composer leaves model choice to its project. */
  coordinated?: boolean;
  /** Speak replies aloud as they land (device-local bot setting). */
  readAloud?: boolean;
  /** The bot's chosen on-device voice for reading replies. */
  voice?: string;
  /** Name spoken in approval announcements. */
  botName?: string;
  /** The one header control that opens the bot's settings sidebar. */
  botSettings?: { open: boolean; toggle(): void };
  /** The companion view shown beside this chat (Computer/Browser, Terminal or Files), or none. */
  companion?: BotsCompanionView | null;
  /** The workspace browser to show beside the chat when the host has no live view service. */
  deviceBrowser?: { browserId: string; serverId: string; workspaceId: string };
  /** The Bot has a browser; false opens the pane on its Terminal with the Screen tab greyed out. */
  hasBrowser?: boolean;
  onCloseCompanion?(): void;
  onCompanionTabChange?(tab: "screen" | "terminal"): void;
  /** Opens the Bot settings sidebar at its Computer section, where browser access is granted. */
  onOpenComputerSettings?(): void;
}

/**
 * Whether the chat's computer cannot be reached. A switched-off computer alternates between failing
 * and retrying, so it stays unreachable until it is actually back.
 */
function useComputerUnreachable(status: string | undefined): boolean {
  const down = status === "offline" || status === "error";
  const [wasDown, setWasDown] = useState(down);
  if (down && !wasDown) setWasDown(true);
  if (status === "online" && wasDown) setWasDown(false);
  return down || (wasDown && status !== "online");
}

/**
 * The chat, or a plain offline note when its computer is unreachable and this device holds none of
 * its messages: there is nothing left to load, so the chat would only spin.
 */
function ChatColumn({
  serverId,
  agentId,
  computerName,
  status,
  pane,
  focus,
  opener,
}: {
  serverId: string;
  agentId: string | null;
  computerName: string;
  status: string | undefined;
  pane: PaneContextValue;
  focus: ReturnType<typeof createPaneFocusContextValue>;
  opener: SubagentOpener;
}) {
  const { t } = useTranslation();
  const unreachable = useComputerUnreachable(status);
  const hasSavedMessages = useSessionStore((state) => {
    const session = state.sessions[serverId];
    if (!session || !agentId) return false;
    const known = session.agents?.has(agentId) || session.agentDetails?.has(agentId);
    return Boolean(known && session.agentStreamTail?.get(agentId)?.length);
  });
  if (unreachable && agentId && !hasSavedMessages)
    return (
      <View style={styles.conversationChat}>
        <View style={styles.conversationNotice} testID="bot-conversation-offline">
          <Text style={styles.muted}>
            {t("{{computer}} is offline", { computer: computerName })}
          </Text>
          <Text style={styles.muted}>{t("agentPanel.unavailable.showAgainWhenReachable")}</Text>
        </View>
      </View>
    );
  return (
    <View style={styles.conversationChat}>
      <PaneProvider value={pane}>
        <PaneFocusProvider value={focus}>
          <SubagentOpenerContext.Provider value={opener}>
            <HideParentReturnContext value>
              <AgentConversationPanel />
            </HideParentReturnContext>
          </SubagentOpenerContext.Provider>
        </PaneFocusProvider>
      </PaneProvider>
    </View>
  );
}

/** The chat's computer in its conversation header, or the plain name when no switcher is given. */
function ConversationHeaderComputer({
  computerSelector,
  compact,
  computerName,
}: {
  computerSelector?: ReactNode;
  compact: boolean;
  computerName: string;
}): ReactNode {
  if (computerSelector) return computerSelector;
  if (compact) return null;
  return (
    <Text style={[styles.muted, styles.conversationHeaderName]} numberOfLines={1}>
      {computerName}
    </Text>
  );
}

function ConversationHeader({
  computerSelector,
  compact,
  computerName,
  headerActions,
  botSettings,
}: Pick<BotsConversationPanelProps, "headerActions" | "computerSelector" | "botSettings"> & {
  compact: boolean;
  computerName: string;
}) {
  return (
    <View style={styles.conversationHeader}>
      <ConversationHeaderComputer
        computerSelector={computerSelector}
        compact={compact}
        computerName={computerName}
      />
      <View style={[styles.row, styles.conversationHeaderActions]}>
        {headerActions}
        {botSettings && <BotSettingsToggle open={botSettings.open} toggle={botSettings.toggle} />}
      </View>
    </View>
  );
}

/** Presentation only: canonical creation, drafts, transcript and host authority keep their owners. */
/** While the person holds control the column has a fixed browser width; a drag does not save it. */
function ignoreRailResize() {}

/** The companion a workspace target asks for, when Bots has one; nothing else navigates away. */
function companionForTarget(target: WorkspaceTabTarget): BotsCompanionView | null {
  if (target.kind === "browser") return { kind: "computer", tab: "screen" };
  if (target.kind === "files") return { kind: "files" };
  if (target.kind === "terminal")
    return { kind: "computer", tab: "terminal", terminalId: target.terminalId };
  return null;
}

function companionRailWidth(input: {
  kind: BotsCompanionView["kind"];
  windowWidth: number;
  takeover: boolean;
  savedWidth: number | undefined;
}): number {
  const { kind, windowWidth, takeover, savedWidth } = input;
  if (kind === "computer") {
    const takeoverWidth = computerPaneRailWidth(takeover);
    if (takeoverWidth !== undefined) return takeoverWidth;
  }
  if (savedWidth !== undefined) return savedWidth;
  if (kind === "files") return Math.min(360, Math.max(260, Math.round(windowWidth * 0.3)));
  return Math.max(480, Math.round(windowWidth * 0.5));
}

function BotsConversationBody(props: BotsConversationPanelProps & { tabId: string }) {
  const { selection, tabId } = props;
  return (
    <View
      style={[
        styles.conversation,
        !(selection.workspaceId && selection.target) && styles.conversationDraft,
      ]}
      testID="bot-conversation"
    >
      {selection.workspaceId && selection.target ? (
        <SaveMessagesProvider
          serverId={selection.serverId}
          agentId={selection.target.kind === "agent" ? selection.target.agentId : null}
          draftId={selection.draftId}
        >
          <BotsWorkspaceConversation
            {...props}
            tabId={tabId}
            workspaceId={selection.workspaceId}
            target={selection.target}
          />
        </SaveMessagesProvider>
      ) : (
        <NewWorkspaceScreen
          key={selection.draftId}
          presentation="library-chat"
          activePathname="/dots"
          isPresentationCurrent={props.isCurrent}
          onOpenConversation={props.onDestination}
          serverId={selection.serverId}
          draftId={selection.draftId}
        />
      )}
    </View>
  );
}

export function BotsConversationPanel(props: BotsConversationPanelProps) {
  const { selection, active } = props;
  const voice = useVoiceOptional();
  // A call owns audio output; read-aloud and reply speakers step aside while one is active.
  const inCall = !!voice && voice.phase !== "disabled";
  const draftKey = buildNewWorkspaceDraftKey(selection.draftId);
  const tabId = JSON.stringify([selection.serverId, selection.workspaceId, selection.draftId]);
  const tabIds = useMemo(() => [tabId], [tabId]);
  return (
    <ForkHiddenProvider value>
      <ComposerPurposeProvider purpose="assistant">
        <ReplySpeechProvider
          autoRead={props.readAloud === true && active}
          disabled={inCall}
          voice={props.voice}
          serverId={selection.serverId}
        >
          <ApprovalSpeech
            serverId={selection.serverId}
            agentId={selection.target?.kind === "agent" ? selection.target.agentId : null}
            botName={props.botName ?? ""}
          />
          <RetainedPanelActivity active={active}>
            <WorkspaceComposerEditingSessionsProvider
              workspaceKey={`bot:${selection.draftId}`}
              tabIds={tabIds}
            >
              <ComposerEditingScope
                tabId={tabId}
                targetKey={selection.target ? JSON.stringify(selection.target) : draftKey}
              >
                {selection.target?.kind === "agent" ? (
                  <BotPausedBanner
                    serverId={selection.serverId}
                    agentId={selection.target.agentId}
                  />
                ) : null}
                <BotsConversationBody {...props} tabId={tabId} />
              </ComposerEditingScope>
            </WorkspaceComposerEditingSessionsProvider>
          </RetainedPanelActivity>
        </ReplySpeechProvider>
      </ComposerPurposeProvider>
    </ForkHiddenProvider>
  );
}

// oxlint-disable-next-line complexity -- One owner for the chat, file modal, companion rail and timeline visibility.
function BotsWorkspaceConversation({
  selection,
  active,
  isCurrent,
  onDestination,
  onClose,
  openCompanion,
  openSupportingWorkspace,
  headerActions,
  headerNotice,
  computerSelector,
  botSettings,
  companion,
  deviceBrowser,
  onCloseCompanion,
  onCompanionTabChange,
  hasBrowser,
  onOpenComputerSettings,
  botName,
  tabId,
  workspaceId,
  target,
}: BotsConversationPanelProps & {
  tabId: string;
  workspaceId: string;
  target: NonNullable<BotsConversationSelection["target"]>;
}) {
  const { t } = useTranslation();
  const hosts = useHosts();
  const computer = hosts.find((host) => host.serverId === selection.serverId);
  const computerName = computer
    ? hostDisplayName(computer)
    : t("agentPanel.unavailable.selectedHost");
  const inheritedActive = useRetainedPanelActive();
  const interactive = active && inheritedActive;
  const instanceId = useId();
  const timelineSourceId = JSON.stringify([
    "bot-conversation",
    selection.serverId,
    workspaceId,
    selection.dotId,
    selection.draftId,
    instanceId,
  ]);
  const agentId = target.kind === "agent" ? target.agentId : null;
  const compact = useIsCompactFormFactor();
  const runsInCloud = useExecutionLocation(selection.serverId)?.kind === "cloud";
  const liveSupported = useHostFeature(selection.serverId, "botLiveBrowser");
  // COMPAT(botTeachRecorder, ADR-0182): the recording controls exist only on a host that advertises it.
  const recorderSupported = useHostFeature(selection.serverId, "botTeachRecorder");
  // The cloud desktop is requested and shown only for a Bot that is meant to run in Amble Cloud;
  // a Bot on a local computer never starts one or reports it unreachable.
  const desktopSupported = useHostFeature(selection.serverId, "botCloudDesktop") && runsInCloud;
  const cloudDesktop = useMemo(
    () => ({
      supported: desktopSupported,
      port: desktopSupported
        ? getBotCloudDesktopPort(selection.serverId, selection.dotId, (request) =>
            requestBotDesktop(selection.serverId, request),
          )
        : null,
    }),
    [desktopSupported, selection.serverId, selection.dotId],
  );
  const hostStatuses = useHostRuntimeConnectionStatuses([selection.serverId]);
  const hostOnline = hostStatuses.get(selection.serverId) === "online";
  const livePorts = useMemo(
    () =>
      liveSupported && agentId
        ? createLiveBrowserPorts(
            agentId,
            (request) => requestBotsLiveBrowser(selection.serverId, request),
            recorderSupported,
          )
        : null,
    [liveSupported, recorderSupported, agentId, selection.serverId],
  );
  // The companion pane and the Files sidebar share the side beside the chat, one at a time.
  const showCompanion = companion != null;
  const showComputer = companion?.kind === "computer";
  const showFiles = companion?.kind === "files";
  // The Computer pane is a side column like the Explorer; it widens to browser size only while this
  // person holds control and goes back to the shared sidebar width when they hand back.
  const [takeover, setTakeover] = useState(false);
  // Side by side like the two-pane workspace: the browser takes half the window by default and the
  // person can drag it; the width is local to this chat and never changes the shared sidebar width.
  const { width: windowWidth } = useWindowDimensions();
  const [splitWidth, setSplitWidth] = useState<{
    kind: "computer" | "files";
    width: number;
  } | null>(null);
  const companionKind = companion?.kind ?? "computer";
  const savedSplitWidth = splitWidth?.kind === companionKind ? splitWidth.width : undefined;
  const railWidth = companionRailWidth({
    kind: companionKind,
    windowWidth,
    takeover,
    savedWidth: savedSplitWidth,
  });
  const setCompanionWidth = useCallback(
    (width: number) => setSplitWidth({ kind: companionKind, width }),
    [companionKind],
  );
  const viewedTimelineSync = useSessionStore(
    (state) => state.sessions[selection.serverId]?.viewedTimelineSync ?? null,
  );
  useEffect(() => {
    if (!interactive || !isCurrent() || !agentId) return;
    void getHostRuntimeStore()
      .prepareAgentTimeline(selection.serverId, agentId)
      .catch(() => undefined);
  }, [agentId, interactive, isCurrent, selection.serverId]);
  useLayoutEffect(() => {
    if (!viewedTimelineSync) return;
    viewedTimelineSync.replaceVisibleAgentIds(
      timelineSourceId,
      interactive && isCurrent() && agentId ? [agentId] : [],
    );
    return () => viewedTimelineSync.replaceVisibleAgentIds(timelineSourceId, []);
  }, [agentId, interactive, isCurrent, timelineSourceId, viewedTimelineSync]);
  const [state, setState] = useState<JsonValue>();
  const importSession = useImportSession({ serverId: selection.serverId, workspaceId });
  const openTarget = useCallback(
    (nextTarget: WorkspaceTabTarget) => {
      if (!interactive || !isCurrent()) return;
      const next = companionForTarget(nextTarget);
      if (next) openCompanion?.(next);
      // Other workspace tabs have no Bots companion; linked files open through the Bots file modal.
    },
    [interactive, isCurrent, openCompanion],
  );
  const revealSupporting = useCallback(
    (open: () => void) => {
      if (interactive && isCurrent()) openSupportingWorkspace?.(open);
    },
    [interactive, isCurrent, openSupportingWorkspace],
  );
  const retarget = useCallback(
    (nextTarget: WorkspaceTabTarget) => {
      if (!isCurrent()) return;
      // Completion of a draft and any replacement draft stay inside this Bots chat. Other targets
      // open the matching companion view where one exists; nothing navigates to the workspace.
      if (nextTarget.kind === "draft" || nextTarget.kind === "agent") {
        onDestination({ serverId: selection.serverId, workspaceId, target: nextTarget });
        return;
      }
      openTarget(nextTarget);
    },
    [isCurrent, onDestination, openTarget, selection.serverId, workspaceId],
  );
  const basePane = useMemo<PaneContextValue>(
    () => ({
      workspace: workspaceRef(selection.serverId, workspaceId),
      host: "main",
      tabId,
      target,
      state,
      openTab: openTarget,
      openPreferredTarget: openTarget,
      openTargetToSide: openTarget,
      closeCurrentTab: onClose,
      retargetCurrentTab: retarget,
      setCurrentTabState: setState,
      openFileInWorkspace: (request) => openTarget({ kind: "file", ...request.location }),
      openImportSheet: importSession.open,
      ...(openSupportingWorkspace ? { revealWorkspaceSupportingView: revealSupporting } : {}),
    }),
    [
      selection.serverId,
      workspaceId,
      tabId,
      target,
      state,
      openTarget,
      onClose,
      retarget,
      importSession.open,
      openSupportingWorkspace,
      revealSupporting,
    ],
  );
  // Linked files open in a modal over the Bots tab instead of taking the person to the workspace.
  const fileModal = useBotsFileModal({ serverId: selection.serverId, workspaceId, basePane });
  const pane = useMemo<PaneContextValue>(
    () => ({ ...basePane, openFileInWorkspace: fileModal.open }),
    [basePane, fileModal.open],
  );
  // A subagent opens over this chat, which gives up keyboard focus while it is covered.
  const subagentModal = useBotsSubagentModal({
    serverId: selection.serverId,
    agentId,
    workspaceId,
    basePane,
  });
  const chatFocused = interactive && !subagentModal.isOpen;
  const focus = useMemo(
    () =>
      createPaneFocusContextValue({ isWorkspaceFocused: interactive, isPaneFocused: chatFocused }),
    [chatFocused, interactive],
  );
  const browserHere = useBrowserOnThisDevice(deviceBrowser);
  // "Allow browser access" in the Computer pane: the same grant the settings panel makes, for the tab
  // the Bot is using, else its saved tab, else the computer's own browser. Owner-checked on the host.
  const allowBrowserAccess = useMemo(() => {
    if (!agentId) return undefined;
    const request = {
      serverId: selection.serverId,
      workspaceId,
      agentId,
      dotId: selection.dotId,
    };
    return (drivenBrowserId?: string) =>
      allowBotBrowserAccess({
        target: request,
        browserIds: runsInCloud ? [] : [drivenBrowserId, deviceBrowser?.browserId],
        request: (next) => requestBotsComputer(selection.serverId, next),
      });
  }, [agentId, selection.serverId, selection.dotId, workspaceId, deviceBrowser, runsInCloud]);
  const companionView = showComputer ? (
    <BotsComputerPane
      dotId={selection.dotId}
      botName={botName || t("Bot")}
      hostName={computerName}
      serverId={selection.serverId}
      agentId={agentId}
      workspaceId={workspaceId}
      hostOnline={hostOnline}
      ports={livePorts}
      // A Bot running in Amble Cloud has its browser on that computer: never mount this device's
      // webview for it. The pane then uses the host's live stream, the cloud view.
      deviceBrowser={runsInCloud ? undefined : browserHere}
      // The live view shows the screen the Bot is using, on this computer or in Amble Cloud.
      hasBrowser={hasBrowser || livePorts !== null}
      cloudDesktop={cloudDesktop}
      compact={compact}
      onscreen={interactive}
      focused={interactive && isCurrent()}
      tab={companion?.kind === "computer" ? companion.tab : "screen"}
      preferredTerminalId={companion?.kind === "computer" ? (companion.terminalId ?? null) : null}
      onTabChange={onCompanionTabChange}
      onClose={onCloseCompanion}
      onOpenSettings={onOpenComputerSettings}
      onAllowBrowser={allowBrowserAccess}
      onControlChange={setTakeover}
    />
  ) : showFiles ? (
    <BotsFilesPane
      basePane={basePane}
      openFile={fileModal.open}
      focused={interactive && isCurrent()}
      onClose={onCloseCompanion}
    />
  ) : null;
  const chatView = (
    <ChatColumn
      serverId={selection.serverId}
      agentId={agentId}
      computerName={computerName}
      status={hostStatuses.get(selection.serverId)}
      pane={pane}
      focus={focus}
      opener={subagentModal.opener}
    />
  );
  return (
    <>
      <ConversationHeader
        computerSelector={computerSelector}
        compact={compact}
        computerName={computerName}
        headerActions={headerActions}
        botSettings={botSettings}
      />
      {headerNotice && <View style={styles.conversationNotice}>{headerNotice}</View>}
      {showCompanion && !compact ? (
        <TreeRail width={railWidth} onWidthChange={takeover ? ignoreRailResize : setCompanionWidth}>
          {chatView}
          <View
            style={styles.conversationBrowserSide}
            testID={showComputer ? "bot-conversation-browser" : "bot-conversation-files"}
          >
            {companionView}
          </View>
        </TreeRail>
      ) : (
        <View style={styles.conversationBodyStacked}>
          {chatView}
          {showComputer && (
            <View style={styles.conversationBrowser} testID="bot-conversation-browser">
              {companionView}
            </View>
          )}
          {showFiles && (
            // Files slide in from the side over the chat, as workspace files do on a phone.
            <Animated.View
              entering={SlideInRight.duration(220)}
              exiting={SlideOutRight.duration(180)}
              style={RNStyleSheet.absoluteFill}
            >
              <View style={styles.conversationFiles} testID="bot-conversation-files">
                {companionView}
              </View>
            </Animated.View>
          )}
        </View>
      )}
      {interactive && importSession.sheet}
      {interactive && fileModal.modal}
      {interactive && subagentModal.modal}
    </>
  );
}
