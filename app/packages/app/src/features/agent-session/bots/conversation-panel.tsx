import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import type { JsonValue } from "@getpaseo/protocol/agent-types";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useBotsFileModal } from "./file-modal";
import { TreeRail } from "@/components/tree-rail";
import { createLiveBrowserPorts, BotsComputerPane, getBotCloudDesktopPort } from "./computer";
import { computerPaneRailWidth } from "./computer/live-browser-model";
import { requestBotDesktop, requestBotsLiveBrowser } from "./host-capabilities";
import { ComposerPurposeProvider } from "@/composer/purpose";
import { RetainedPanelActivity, useRetainedPanelActive } from "@/components/retained-panel";
import {
  ComposerEditingScope,
  WorkspaceComposerEditingSessionsProvider,
} from "@/composer/editing-session";
import { ForkHiddenProvider } from "@/hooks/fork-chat-destination";
import { useImportSession } from "@/hooks/use-import-session";
import { AboveComposerSlotProvider } from "@/panels/above-composer-slot";
import { AgentConversationPanel } from "@/panels/agent-panel";
import { BotsSuggestionSlot } from "./suggestions/slot";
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
import { styles } from "./styles";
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
  selection: BotsConversationSelection;
  active: boolean;
  isCurrent(): boolean;
  onDestination(destination: NewWorkspaceConversationDestination): void;
  onClose(): void;
  openWorkspace(destination: NewWorkspaceConversationDestination): void;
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
  /** The bot's running browser is shown inside this chat instead of a workspace tab. */
  browserOpen?: boolean;
  /** The workspace browser to show beside the chat when the host has no live view service. */
  deviceBrowser?: { browserId: string; serverId: string; workspaceId: string };
  /** The Bot has a browser; false opens the pane on its Terminal with the Screen tab greyed out. */
  hasBrowser?: boolean;
  onCloseBrowser?(): void;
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
  aboveComposer,
}: {
  serverId: string;
  agentId: string | null;
  computerName: string;
  status: string | undefined;
  pane: PaneContextValue;
  focus: ReturnType<typeof createPaneFocusContextValue>;
  /** What this Bot's chat draws above its composer (its suggestion card). */
  aboveComposer: ReactNode;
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
          <HideParentReturnContext value>
            <AboveComposerSlotProvider value={aboveComposer}>
              <AgentConversationPanel />
            </AboveComposerSlotProvider>
          </HideParentReturnContext>
        </PaneFocusProvider>
      </PaneProvider>
    </View>
  );
}

/** Presentation only: canonical creation, drafts, transcript and host authority keep their owners. */
/** While the person holds control the column has a fixed browser width; a drag does not save it. */
function ignoreRailResize() {}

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
        <BotsWorkspaceConversation
          {...props}
          tabId={tabId}
          workspaceId={selection.workspaceId}
          target={selection.target}
        />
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
      <ComposerPurposeProvider purpose="assistant" hideModelControls={Boolean(props.coordinated)}>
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
                <BotsConversationBody {...props} tabId={tabId} />
              </ComposerEditingScope>
            </WorkspaceComposerEditingSessionsProvider>
          </RetainedPanelActivity>
        </ReplySpeechProvider>
      </ComposerPurposeProvider>
    </ForkHiddenProvider>
  );
}

/** The Bot's suggestion card above its composer; nothing for a chat that is still a draft. */
function ConversationSuggestions({
  agentId,
  botName,
  ...rest
}: {
  serverId: string;
  agentId: string | null;
  dotId: string;
  draftId: string;
  workspaceId: string;
  botName: string | undefined;
  compact: boolean;
}) {
  const { t } = useTranslation();
  if (!agentId) return null;
  return <BotsSuggestionSlot {...rest} agentId={agentId} botName={botName || t("Bot")} />;
}

function BotsWorkspaceConversation({
  selection,
  active,
  isCurrent,
  onDestination,
  onClose,
  openWorkspace,
  openSupportingWorkspace,
  headerActions,
  headerNotice,
  botSettings,
  browserOpen,
  deviceBrowser,
  onCloseBrowser,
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
  // The pane itself says what is missing (no browser, no live view), so it opens for a terminal alone.
  const showBrowser = browserOpen === true;
  // The Computer pane is a side column like the Explorer; it widens to browser size only while this
  // person holds control and goes back to the shared sidebar width when they hand back.
  const [takeover, setTakeover] = useState(false);
  // Side by side like the two-pane workspace: the browser takes half the window by default and the
  // person can drag it; the width is local to this chat and never changes the shared sidebar width.
  const { width: windowWidth } = useWindowDimensions();
  const [splitWidth, setSplitWidth] = useState<number | undefined>(undefined);
  const railWidth =
    computerPaneRailWidth(takeover) ?? splitWidth ?? Math.max(480, Math.round(windowWidth * 0.5));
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
      if (interactive && isCurrent())
        openWorkspace({ serverId: selection.serverId, workspaceId, target: nextTarget });
    },
    [interactive, isCurrent, openWorkspace, selection.serverId, workspaceId],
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
      // Only canonical completion of this pending draft stays embedded. Advanced
      // /clear replacement drafts retain their existing workspace creation owner.
      if (target.kind === "draft" && nextTarget.kind === "agent")
        onDestination({ serverId: selection.serverId, workspaceId, target: nextTarget });
      else openTarget(nextTarget);
    },
    [isCurrent, onDestination, openTarget, selection.serverId, target.kind, workspaceId],
  );
  const basePane = useMemo<PaneContextValue>(
    () => ({
      serverId: selection.serverId,
      workspaceId,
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
  const focus = useMemo(
    () =>
      createPaneFocusContextValue({ isWorkspaceFocused: interactive, isPaneFocused: interactive }),
    [interactive],
  );
  const browserView = showBrowser ? (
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
      deviceBrowser={runsInCloud ? undefined : deviceBrowser}
      // The live view shows the screen the Bot is using, on this computer or in Amble Cloud.
      hasBrowser={hasBrowser || livePorts !== null}
      cloudDesktop={cloudDesktop}
      compact={compact}
      onscreen={interactive}
      focused={interactive && isCurrent()}
      onClose={onCloseBrowser}
      onOpenSettings={onOpenComputerSettings}
      onControlChange={setTakeover}
    />
  ) : null;
  const aboveComposer = useMemo(
    () => (
      <ConversationSuggestions
        serverId={selection.serverId}
        agentId={agentId}
        dotId={selection.dotId}
        draftId={selection.draftId}
        workspaceId={workspaceId}
        botName={botName}
        compact={compact}
      />
    ),
    [
      agentId,
      selection.serverId,
      selection.dotId,
      selection.draftId,
      botName,
      compact,
      workspaceId,
    ],
  );
  const chatView = (
    <ChatColumn
      serverId={selection.serverId}
      agentId={agentId}
      computerName={computerName}
      status={hostStatuses.get(selection.serverId)}
      pane={pane}
      focus={focus}
      aboveComposer={aboveComposer}
    />
  );
  return (
    <>
      <View style={styles.conversationHeader}>
        {/* Compact layouts drop the computer name (the sidebar shows it) so the controls sit higher. */}
        {!compact && (
          <Text style={[styles.muted, styles.conversationHeaderName]} numberOfLines={1}>
            {computerName}
          </Text>
        )}
        <View style={[styles.row, styles.conversationHeaderActions]}>
          {headerActions}
          {botSettings && <BotSettingsToggle open={botSettings.open} toggle={botSettings.toggle} />}
        </View>
      </View>
      {headerNotice && <View style={styles.conversationNotice}>{headerNotice}</View>}
      {showBrowser && !compact ? (
        <TreeRail width={railWidth} onWidthChange={takeover ? ignoreRailResize : setSplitWidth}>
          {chatView}
          <View style={styles.conversationBrowserSide} testID="bot-conversation-browser">
            {browserView}
          </View>
        </TreeRail>
      ) : (
        <View style={styles.conversationBodyStacked}>
          {chatView}
          {showBrowser && (
            <View style={styles.conversationBrowser} testID="bot-conversation-browser">
              {browserView}
            </View>
          )}
        </View>
      )}
      {interactive && importSession.sheet}
      {interactive && fileModal.modal}
    </>
  );
}
