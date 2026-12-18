// A Bot's chat in the new Bots layout (`DESIGN.md` §2, §5): the chat's own header (the Bot's face,
// name and what it is doing, then New chat, Call, its computer view and its Bot panel), then Amble's canonical
// chat. Before a chat is sent, that is the Bots start composer; once a
// conversation exists, it is the canonical agent panel with the app's queue, Stop and transcript.
// The chat body, drafts, creation, recovery and host authority keep their existing owners.
import { BotsBrowserPanelContext } from "../browser-panel";
import {
  ArrowLeft,
  Ellipsis,
  FolderOpen,
  MonitorPlay,
  PanelRight,
  Plus,
} from "lucide-react-native";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useBotsStrings } from "../kit/strings";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useFetchQuery } from "@/data/query";
import { WindowControlsStrip } from "@/components/desktop/window-controls-strip";
import { Button } from "@/components/ui/button";
import {
  getHostRuntimeStore,
  isHostRuntimeConnected,
  useHostRuntimeConnectionStatuses,
} from "@/runtime/host-runtime";
import {
  clearAgentProfileDraftIntent,
  saveAgentModelDraftIntent,
  saveAgentProfileDraftIntent,
} from "@/agent-profiles/draft-intent";
import { keepsBotModelSetting } from "../model-selection";
import { buildNewWorkspaceDraftKey } from "@/stores/draft-keys";
import { flushDraftPersistStorage, useDraftStore } from "@/stores/draft-store";
import type { NewWorkspaceConversationDestination } from "@/screens/new-workspace-screen";
import {
  agentBrowserPorts,
  botsBrowserAvailable,
  deviceBrowserFor,
  useBotsBrowserView,
} from "../computer/browser-view";
import { findAgentBrowser, openAgentBrowser } from "../computer";
import { BotsConversationPanel, type BotsConversationSelection } from "../conversation-panel";
import { BotFace, Text } from "../kit/components";
import { BotCallButton } from "./call-button";
import { buttonGlyph } from "../kit/components/icon";
import { botsColor } from "../kit/tokens";
import { chatToOpen } from "../bot-dock/data";
import { validBotsSource } from "../composer-source";
import { useChatComputerMove } from "../computer-move/controller";
import { prepareDotChat } from "../handoff";
import type { SpecialistSettingsGroup } from "../dot-home";
import type { Dot, DotChat, DotsData, Page } from "../model";
import { useTranslation } from "react-i18next";
import { StatusIcon } from "@/components/status-icon";
import { getStatusBucketLabel } from "@/hooks/sidebar-status-view-model";
import { BotsStartComposer } from "../start-composer";
import { BotsComposerSource, BotsComposerSourceError } from "../composer-source-row";
import { BotQuickActions, useQuickDraft } from "./quick-actions";
import { makeBotsDraftPolicy, saveBotsDraftContext, saveBotsDraftPolicy } from "../draft-policy";
import { prepareBotsCreationDraft } from "../creation-receipts";
import { dotsRepository as repository } from "../device-store";
import { loadAttention } from "../seams/api/attention";
import { KINDS } from "../seams/live";
import { botIsOffline, botStatusOf, type BotStatus, type BotWaiting } from "./bot-status";
import { useChatBuckets } from "./use-agent-buckets";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import type { FrameWidth } from "./frame-model";
import {
  ChatHeaderTools,
  ChatLearningSheet,
  ChatTranscriptSheet,
  useChatExport,
  useRoomTranscript,
} from "./chat-tools";
import { coordinatedProject } from "../project-board/model";
import type { BotsCompanionRequest } from "../computer/companion-view";

const BACK = buttonGlyph(ArrowLeft);
const WatchIcon = buttonGlyph(MonitorPlay);
const FilesIcon = buttonGlyph(FolderOpen);
const SettingsIcon = buttonGlyph(PanelRight);
const MoreIcon = buttonGlyph(Ellipsis);

/** The Bot's face in the header, with the agent chats' status icon on it. */
function ChatFace({ dot, status }: { dot: Dot; status: BotStatus }) {
  const { t } = useBotsStrings();
  const { t: appT } = useTranslation();
  // A failed or finished chat has no words of its own in the line, so it is named.
  const unsaid = !status.note && status.bucket && status.bucket !== "running";
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        unsaid && status.bucket ? getStatusBucketLabel(status.bucket, appT) : status.line
      }
      testID="bots-next-chat-status"
    >
      <StatusIcon statusBucket={status.bucket} size={32} backdrop="surface0">
        <BotFace seed={dot.id} name={botName(dot, t("Unnamed bot"))} size={32} />
      </StatusIcon>
    </View>
  );
}

/** What the face's icon cannot say, under the Bot's name. */
function ChatNote({ note }: { note: string | null }) {
  return note ? (
    <Text tone="muted" numberOfLines={1} testID="bots-next-chat-status-note">
      {note}
    </Text>
  ) : null;
}

/** As many Bots as one device holds. */
const CHAT_LIMIT = 512;

/** What waits on the person, per Bot, from the host's Needs you. */
function useWaiting(enabled: boolean): ReadonlyMap<string, BotWaiting> {
  const { data } = useFetchQuery({
    dataShape: "list",
    staleTimeMs: 0,
    queryKey: [...KINDS.needsYou, "by-bot"],
    queryFn: loadAttention,
    enabled,
  });
  return useMemo(
    () =>
      new Map(
        (enabled ? (data ?? []) : []).map((row) => [
          row.botId,
          { approvals: row.approvals.length, questions: row.questions.length },
        ]),
      ),
    [data, enabled],
  );
}

function botName(dot: Dot, fallback: string): string {
  return dot.name.trim() || fallback;
}

const WATCH_STATES = { open: { expanded: true }, closed: { expanded: false } } as const;

/**
 * The Bot's companion pane beside its chat: Computer (screen/browser and terminal) or workspace
 * Files. It needs a chat that has started for the computer and a workspace for Files; the pane
 * says what is missing.
 */
function useChatCompanion(data: DotsData, dot: Dot, selection: BotsConversationSelection | null) {
  const view = useBotsBrowserView(selection);
  const started = selection?.target?.kind === "agent";
  const hasWorkspace = Boolean(selection?.workspaceId);
  const found = selection
    ? findAgentBrowser(dot.id, agentBrowserPorts(dot.id, selection.draftId)) !== null
    : false;
  const hasBrowser = botsBrowserAvailable(data, dot.id, selection?.target ?? null) || found;
  const toggle = useCallback(() => {
    if (!selection || selection.target?.kind !== "agent") return;
    if (view.open) {
      view.close();
      return;
    }
    openAgentBrowser(
      dot.id,
      { ...agentBrowserPorts(dot.id, selection.draftId), showBrowser: () => view.toggle(dot.id) },
      true,
    );
  }, [dot.id, selection, view]);
  const toggleFiles = useCallback(() => {
    if (!hasWorkspace) return;
    view.toggleFiles(dot.id);
  }, [dot.id, hasWorkspace, view]);
  return {
    companion: view.view,
    open: view.open,
    filesOpen: view.filesOpen,
    openView: view.openView,
    setTab: view.setTab,
    started,
    hasWorkspace,
    hasBrowser,
    toggle,
    toggleFiles,
    close: view.close,
    show: view.show,
    state: view.open ? WATCH_STATES.open : WATCH_STATES.closed,
    filesState: view.filesOpen ? WATCH_STATES.open : WATCH_STATES.closed,
  };
}

/** The Bot's newest chat the canonical agent panel can open, when its computer knows the workspace. */
function savedChat(data: DotsData, dotId: string): DotChat | undefined {
  return chatToOpen(
    data.chats.filter((chat) => chat.dotId === dotId && chat.agentId && chat.serverId),
    dotId,
    null,
  );
}

/** The saved chat behind a selection, once its computer has linked it. */
function linkedChatOf(data: DotsData, selection: BotsConversationSelection): DotChat | null {
  const target = selection.target;
  if (target?.kind !== "agent") return null;
  return (
    data.chats.find(
      (row) =>
        row.dotId === selection.dotId &&
        row.draftId === selection.draftId &&
        row.serverId === selection.serverId &&
        row.workspaceId === selection.workspaceId &&
        row.agentId === target.agentId,
    ) ?? null
  );
}

function selectionOf(data: DotsData, dotId: string): BotsConversationSelection | null {
  return selectionOfChat(savedChat(data, dotId));
}

/** The canonical panel's selection for `chat`, when it runs on a computer the app knows. */
function selectionOfChat(chat: DotChat | undefined): BotsConversationSelection | null {
  if (!chat?.agentId || !chat.serverId || !chat.workspaceId) return null;
  return {
    dotId: chat.dotId,
    draftId: chat.draftId,
    serverId: chat.serverId,
    workspaceId: chat.workspaceId,
    target: { kind: "agent", agentId: chat.agentId },
  };
}

/** Only a saved profile that is still applied has to wait for its computer. */
function composerAvailable(
  data: DotsData,
  dot: Dot,
  connections: ReadonlyMap<string, string>,
): boolean {
  const profile = dot.profileBinding;
  if (!profile || dot.modelBinding || !keepsBotModelSetting(data, dot)) return true;
  return connections.get(profile.serverId) === "online";
}

/** The computer a Bot's next chat starts on, . */
function startServerId(dot: Dot, hostId: string | null): string {
  return (
    dot.modelBinding?.serverId ??
    dot.profileBinding?.serverId ??
    dot.computerBinding?.serverId ??
    hostId ??
    ""
  );
}

type FrameDraftSteps = Pick<
  Parameters<typeof prepareDotChat>[1],
  "preparePolicy" | "prepareModel" | "prepareProfile" | "saveDraft"
>;

/**
 * The steps that make a Bot's draft ready, shared by the composer's and a page chat's preparation:
 * the reviewed Bot request, the model or profile intent, and the draft's instructions and text.
 */
export function frameDraftSteps(dot: Dot): FrameDraftSteps {
  return {
    preparePolicy: async (id) => {
      await prepareBotsCreationDraft(id, dot.id);
      const intent = makeBotsDraftPolicy(repository.getSnapshot().data, dot, id);
      if (intent) await saveBotsDraftPolicy(intent);
    },
    prepareModel: async (id, binding) => {
      if (!keepsBotModelSetting(repository.getSnapshot().data, dot)) return;
      await saveAgentModelDraftIntent({ draftId: id, ...binding });
    },
    prepareProfile: async (id, binding) => {
      if (!keepsBotModelSetting(repository.getSnapshot().data, dot)) return;
      const runtime = getHostRuntimeStore();
      const client = runtime.getClient(binding.serverId);
      if (!client || !isHostRuntimeConnected(runtime.getSnapshot(binding.serverId)))
        throw new Error("DOTS_PROFILE_UNAVAILABLE");
      const { config } = await client.getDaemonConfig();
      const profile = config.agentProfiles?.find((entry) => entry.id === binding.profileId);
      if (!profile) throw new Error("DOTS_PROFILE_UNAVAILABLE");
      await saveAgentProfileDraftIntent({ draftId: id, serverId: binding.serverId, profile });
    },
    saveDraft: async ({ draftId: id, text, instructions }) => {
      await saveBotsDraftContext(id, instructions);
      await saveDraftText(id, text);
    },
  };
}

async function saveDraftText(id: string, text: string): Promise<void> {
  const draftKey = buildNewWorkspaceDraftKey(id);
  if (await useDraftStore.getState().hydrateDraftInput({ draftKey })) return;
  useDraftStore.getState().saveDraftInput({
    draftKey,
    draft: { text, attachments: [] },
  });
  await flushDraftPersistStorage();
}

/**
 * Prepare the Bot's composer draft the reviewed Bot request,
 * the model or profile intent, the instructions and the draft's text, then the Bot's held draft id.
 * Called before the composer accepts a Send; a throw leaves the composer saying why.
 */
export async function prepareFrameChat(
  dot: Dot,
  task: string,
  draftId: string,
  page: Page | null = null,
): Promise<void> {
  if (dot.composerDraftId === draftId) {
    // A draft held from before this Bot's model came from the composer may carry the old default.
    if (!keepsBotModelSetting(repository.getSnapshot().data, dot))
      await clearAgentProfileDraftIntent(draftId);
    await repository.flush();
    return;
  }
  await prepareDotChat(
    { dot, task, page, allowEmptyTask: true, allowUnnamedDot: true },
    {
      createId: () => draftId,
      saveBot: () => repository.flush(),
      ...frameDraftSteps(dot),
      // The composer snapshots the instructions at Send, after the Source page can be entered.
      // Saving them here too would make that later snapshot conflict.
      saveDraft: ({ draftId: id, text }) => saveDraftText(id, text),
      recordDraft: async (id) => {
        if (
          !repository.change((current) => ({
            ...current,
            dots: current.dots.map((row) =>
              row.id === dot.id ? { ...row, composerDraftId: id } : row,
            ),
          }))
        )
          throw new Error("DOTS_SAVE_REQUIRED");
        await repository.flush();
      },
      openDraft: () => undefined,
    },
  );
}

export type BotsChatRequest =
  | { key: string; action: "open"; chat: DotChat }
  | { key: string; action: "leave"; draftId: string }
  /** Shows the Bot's empty start composer; nothing is sent. */
  | { key: string; action: "new" };

/** The chat header's companion toggles: Computer (screen/browser and terminal) and Files. */
function ChatCompanionButtons({ watch }: { watch: ReturnType<typeof useChatCompanion> }) {
  const { t } = useBotsStrings();
  return (
    <>
      {watch.started ? (
        <Button
          size="sm"
          variant="ghost"
          leftIcon={WatchIcon}
          onPress={watch.toggle}
          accessibilityLabel={watch.open ? t("Hide computer view") : t("Watch computer")}
          accessibilityState={watch.state}
          testID="bots-next-chat-watch"
        />
      ) : null}
      {watch.hasWorkspace ? (
        <Button
          size="sm"
          variant="ghost"
          leftIcon={FilesIcon}
          onPress={watch.toggleFiles}
          accessibilityLabel={watch.filesOpen ? t("Hide files") : t("Files")}
          accessibilityState={watch.filesState}
          testID="bots-next-chat-files"
        />
      ) : null}
    </>
  );
}

/** Call, on the chat shown here; the start composer has no chat to call yet. */
function ChatCallButton({
  dot,
  selection,
  size,
  hideLabel = false,
}: {
  dot: Dot;
  selection: BotsConversationSelection | null;
  size: FrameWidth;
  hideLabel?: boolean;
}) {
  const { t } = useBotsStrings();
  return (
    <BotCallButton
      dot={dot}
      serverId={selection?.serverId ?? ""}
      agentId={selection?.target?.kind === "agent" ? selection.target.agentId : null}
      label={size === "compact" || hideLabel ? null : t("Call")}
      testID="bots-next-chat-call"
    />
  );
}

export interface BotsChatProps {
  data: DotsData;
  /** The Bot whose chat fills this place. */
  dot: Dot;
  /** The host the shared screens read from, or null when none that keeps Bots is connected. */
  hostId: string | null;
  /** The width the frame laid out for. */
  size: FrameWidth;
  /** The host's first list of agents has not arrived yet: status is not claimed until it does. */
  loading?: boolean;
  /** Phones push a chat over the tabs; this goes back to the list. */
  onBack?(): void;
  /** Opens the Bot panel for `dotId`, at one part of its settings when `group` is given. */
  showBotPanel(dotId: string, group?: SpecialistSettingsGroup): void;
  /** The Bot panel is open beside or in place of this chat. */
  panelOpen?: boolean;
  /** A chat the Bot panel asked to open, or to leave because it was archived or deleted. */
  chatRequest?: BotsChatRequest;
  onChatRequestApplied?(key: string): void;
  /** The chat shown for `dotId` changed: its draft id, or null for the start composer. */
  onShownChat?(dotId: string, draftId: string | null): void;
  /** Text Home asked to place in this Bot's composer, once, unsent. */
  textRequest?: { key: string; text: string };
  onTextRequestApplied?(key: string): void;
  /** A companion view the Bot panel's settings asked the chat to show beside it. */
  companionRequest?: BotsCompanionRequest;
  onCompanionRequestApplied?(key: string): void;
}

/** What the shown chat adds around itself: its export, and what a project's Coordinator changes. */
function useChatExtras({
  data,
  dot,
  selection,
  showBotPanel,
  setSelection,
  hideExportLabel,
  onMenuOpen,
  menuRowStyle,
}: {
  data: DotsData;
  dot: Dot;
  selection: BotsConversationSelection | null;
  showBotPanel: BotsChatProps["showBotPanel"];
  setSelection(next: BotsConversationSelection): void;
  hideExportLabel?: boolean;
  onMenuOpen?: () => void;
  menuRowStyle?: StyleProp<ViewStyle>;
}) {
  const linkedChat = selection ? linkedChatOf(data, selection) : null;
  const showChat = useCallback(
    (chat: DotChat) => {
      const next = selectionOfChat(chat);
      if (next) setSelection(next);
    },
    [setSelection],
  );
  const chatExport = useChatExport({
    data,
    dot,
    chat: linkedChat,
    showBotPanel,
    openChat: showChat,
    hideExportLabel,
    onMenuOpen,
    menuRowStyle,
  });
  // A Coordinator's model is the project's, not picked per chat.
  const coordinator = Boolean(coordinatedProject(data, dot.id));
  const coordinated = coordinator && selection?.target?.kind === "agent";
  const move = useChatComputerMove({
    data,
    dot,
    shownDraftId: selection?.draftId ?? null,
    linkedChat,
    // A Coordinator stays on its project's computer.
    enabled: !coordinator,
    showChat,
  });
  return { linkedChat, chatExport, coordinator, coordinated, move };
}

/** Phone overflow for a Bot's chat: Watch, Files, Save to Space, learning and transcript. */
function ChatMoreSheet({
  visible,
  onClose,
  watch,
  data,
  dot,
  chat,
  menuAction,
  onOpenLearning,
  onOpenTranscript,
}: {
  visible: boolean;
  onClose(): void;
  watch: ReturnType<typeof useChatCompanion>;
  data: DotsData;
  dot: Dot;
  chat: DotChat | null;
  menuAction: ReactNode;
  onOpenLearning(): void;
  onOpenTranscript(): void;
}) {
  const { t } = useBotsStrings();
  const header = useMemo(() => ({ title: t("More") }), [t]);
  if (!visible) return null;
  return (
    <AdaptiveModalSheet
      visible
      onClose={onClose}
      header={header}
      testID="bots-next-chat-more-sheet"
    >
      <View style={styles.moreSheet} testID="bots-next-chat-more-actions">
        {watch.started ? (
          <Button
            size="md"
            variant="ghost"
            style={styles.moreAction}
            leftIcon={WatchIcon}
            onPress={() => {
              watch.toggle();
              onClose();
            }}
            accessibilityLabel={watch.open ? t("Hide computer view") : t("Watch computer")}
            accessibilityState={watch.state}
            testID="bots-next-chat-watch"
          >
            {watch.open ? t("Hide computer view") : t("Watch computer")}
          </Button>
        ) : null}
        {watch.hasWorkspace ? (
          <Button
            size="md"
            variant="ghost"
            style={styles.moreAction}
            leftIcon={FilesIcon}
            onPress={() => {
              watch.toggleFiles();
              onClose();
            }}
            accessibilityLabel={watch.filesOpen ? t("Hide files") : t("Files")}
            accessibilityState={watch.filesState}
            testID="bots-next-chat-files"
          >
            {watch.filesOpen ? t("Hide files") : t("Files")}
          </Button>
        ) : null}
        <ChatHeaderTools
          action={menuAction}
          data={data}
          dot={dot}
          chat={chat}
          showLabels
          size="md"
          rowStyle={styles.moreAction}
          onOpenLearning={onOpenLearning}
          onOpenTranscript={onOpenTranscript}
        />
      </View>
    </AdaptiveModalSheet>
  );
}

/** Whether this chat has actions the phone's More sheet holds beyond the header buttons. */
function chatHasMenu(
  watch: ReturnType<typeof useChatCompanion>,
  chat: DotChat | null,
  transcript: boolean,
): boolean {
  return Boolean(chat) || watch.started || watch.hasWorkspace || transcript;
}

/** Inline button labels need a wide header without the Bot panel sharing its width. */
function inlineHeaderLabels(size: FrameWidth, panelOpen: boolean): boolean {
  return size === "wide" && !panelOpen;
}

function chatMoreVisible(size: FrameWidth, moreOpen: boolean, hasMenu: boolean): boolean {
  return size === "compact" && moreOpen && hasMenu;
}

/** The chat header's right side: New chat, Call, companion and overflow actions, and Bot settings. */
function ChatHeaderActions({
  data,
  dot,
  size,
  selection,
  watch,
  chat,
  chatExport,
  panelOpen,
  hideLabels,
  hasMenuActions,
  moreOpen,
  onOpenMore,
  onNewChat,
  onTogglePanel,
  onOpenLearning,
  onOpenTranscript,
}: {
  data: DotsData;
  dot: Dot;
  size: FrameWidth;
  selection: BotsConversationSelection | null;
  watch: ReturnType<typeof useChatCompanion>;
  chat: DotChat | null;
  chatExport: ReturnType<typeof useChatExport>;
  panelOpen: boolean;
  hideLabels: boolean;
  hasMenuActions: boolean;
  moreOpen: boolean;
  onOpenMore(): void;
  onNewChat(): void;
  onTogglePanel(): void;
  onOpenLearning(): void;
  onOpenTranscript(): void;
}) {
  const { t } = useBotsStrings();
  const panelState = useMemo(() => ({ expanded: panelOpen }), [panelOpen]);
  return (
    <View style={styles.actions} testID="bots-next-chat-actions">
      <Button
        size="sm"
        variant="ghost"
        leftIcon={Plus}
        onPress={onNewChat}
        accessibilityLabel={t("New chat")}
        testID="bots-next-chat-new"
      >
        {hideLabels ? null : t("New chat")}
      </Button>
      <ChatCallButton dot={dot} selection={selection} size={size} hideLabel={hideLabels} />
      {size === "compact" ? (
        hasMenuActions ? (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={MoreIcon}
            onPress={onOpenMore}
            accessibilityLabel={t("More")}
            accessibilityState={{ expanded: moreOpen }}
            testID="bots-next-chat-more"
          />
        ) : null
      ) : (
        <>
          <ChatCompanionButtons watch={watch} />
          <ChatHeaderTools
            action={chatExport.action}
            data={data}
            dot={dot}
            chat={chat}
            onOpenLearning={onOpenLearning}
            onOpenTranscript={onOpenTranscript}
          />
        </>
      )}
      <Button
        size="sm"
        variant="ghost"
        leftIcon={SettingsIcon}
        onPress={onTogglePanel}
        accessibilityLabel={t("Bot settings")}
        accessibilityState={panelState}
        testID="bots-next-chat-settings"
      />
    </View>
  );
}

/**
 * One Bot's chat: its header, then the canonical composer or agent panel. The panel is keyed by
 * the draft it shows, so a new chat starts from a clean editor while an
 * open chat keeps its own caret and fullscreen state.
 */
export function BotsChat({
  data,
  dot,
  hostId,
  size,
  loading = false,
  onBack,
  showBotPanel,
  panelOpen = false,
  chatRequest,
  onChatRequestApplied,
  onShownChat,
  textRequest,
  onTextRequestApplied,
  companionRequest,
  onCompanionRequestApplied,
}: BotsChatProps) {
  const { t } = useBotsStrings();
  const [moreOpen, setMoreOpen] = useState(false);
  const [learningOpen, setLearningOpen] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [selection, setSelection] = useState<BotsConversationSelection | null>(() =>
    selectionOf(data, dot.id),
  );
  // A message from Home starts a new chat for this Bot; it is
  // placed in the composer, never sent.
  useEffect(() => {
    if (textRequest) setSelection(null);
  }, [textRequest]);
  // The Bot panel's chats list opens one of this Bot's chats here, or leaves one it removed.
  useEffect(() => {
    if (!chatRequest) return;
    if (chatRequest.action === "open") {
      const next = selectionOfChat(chatRequest.chat);
      if (next && next.dotId === dot.id) setSelection(next);
    } else if (chatRequest.action === "new") {
      setSelection(null);
    } else {
      setSelection((current) => (current?.draftId === chatRequest.draftId ? null : current));
    }
    onChatRequestApplied?.(chatRequest.key);
  }, [chatRequest, dot.id, onChatRequestApplied]);
  const shownDraftId = selection?.draftId ?? null;
  useEffect(() => {
    onShownChat?.(dot.id, shownDraftId);
  }, [dot.id, onShownChat, shownDraftId]);
  const bucketOf = useChatBuckets();
  const waiting = useWaiting(Boolean(hostId) && !loading);
  const source = data.taskSources?.[dot.id] ?? "";
  const connections = useHostRuntimeConnectionStatuses([
    startServerId(dot, hostId),
    resolveDotComputerServerId(dot, data.chats, data.runsOn) ?? "",
  ]);
  const offline = botIsOffline(data, dot, connections);
  const available = composerAvailable(data, dot, connections);
  const status = useMemo(() => {
    return botStatusOf({
      botId: dot.id,
      name: botName(dot, t("Unnamed bot")),
      waiting: waiting.get(dot.id),
      chats: data.chats,
      bucketOf,
      offline,
    });
  }, [bucketOf, data.chats, dot, offline, t, waiting]);
  const disabled = !dot.name.trim() || data.chats.length >= CHAT_LIMIT || !validBotsSource(source);
  const isCurrentChat = useCallback(() => true, []);
  const getSnapshot = useCallback(() => repository.getSnapshot(), []);
  const saveBot = useCallback(() => repository.flush(), []);
  const changeText = useCallback(
    (text: string) =>
      void repository.change((snapshot) => ({
        ...snapshot,
        tasks: { ...snapshot.tasks, [dot.id]: text },
      })),
    [dot.id],
  );
  const quickDraft = useQuickDraft(textRequest, onTextRequestApplied);
  const changeSource = useCallback(
    (text: string) =>
      void repository.change((snapshot) => ({
        ...snapshot,
        taskSources: { ...snapshot.taskSources, [dot.id]: text },
      })),
    [dot.id],
  );
  const prepareChat = useCallback(
    (owner: Dot, task: string, _page: Page | null, composer?: { draftId: string }) => {
      if (!composer) return undefined;
      return prepareFrameChat(owner, task, composer.draftId);
    },
    [],
  );
  const openSettings = useCallback(
    (group?: SpecialistSettingsGroup) => showBotPanel(dot.id, group),
    [dot.id, showBotPanel],
  );
  // Watch: the Bot's computer (its screen, terminal and what it did), and workspace Files, beside
  // this chat, inside this chat. Hidden until asked for; one companion view at a time.
  const watch = useChatCompanion(data, dot, selection);
  const transcript = useRoomTranscript(data, dot);
  const { openView } = watch;
  useEffect(() => {
    if (!companionRequest || companionRequest.dotId !== dot.id) return;
    if (companionRequest.view.kind === "files" && !selection?.workspaceId) {
      onCompanionRequestApplied?.(companionRequest.key);
      return;
    }
    openView(dot.id, companionRequest.view);
    onCompanionRequestApplied?.(companionRequest.key);
  }, [companionRequest, dot.id, onCompanionRequestApplied, openView, selection?.workspaceId]);
  // A transcript card that needs the person in the Bot's browser opens the side pane in place.
  const showWatch = watch.show;
  const browserPanel = useMemo(() => ({ show: () => showWatch(dot.id) }), [showWatch, dot.id]);
  const openComputerSettings = useCallback(
    () => showBotPanel(dot.id, "computer"),
    [dot.id, showBotPanel],
  );
  const togglePanel = useCallback(() => showBotPanel(dot.id), [dot.id, showBotPanel]);
  const newChat = useCallback(() => setSelection(null), []);
  const receiveStartDestination = useCallback(
    (dotId: string, draftId: string, destination: NewWorkspaceConversationDestination) => {
      const target = destination.target;
      if (target.kind !== "draft" && target.kind !== "agent") return;
      setSelection({
        dotId,
        draftId,
        serverId: destination.serverId,
        workspaceId: destination.workspaceId,
        target,
      });
    },
    [],
  );
  const receivePanelDestination = useCallback(
    (destination: NewWorkspaceConversationDestination) => {
      const target = destination.target;
      if (target.kind !== "draft" && target.kind !== "agent") return;
      setSelection((current) =>
        current
          ? {
              ...current,
              serverId: destination.serverId,
              workspaceId: destination.workspaceId,
              target,
            }
          : current,
      );
    },
    [],
  );
  const closeChat = useCallback(() => setSelection(null), []);
  const closeMore = useCallback(() => setMoreOpen(false), []);
  const openLearning = useCallback(() => {
    setMoreOpen(false);
    setLearningOpen(true);
  }, []);
  const openTranscript = useCallback(() => {
    setMoreOpen(false);
    setTranscriptOpen(true);
  }, []);
  const closeLearning = useCallback(() => setLearningOpen(false), []);
  const closeTranscript = useCallback(() => setTranscriptOpen(false), []);
  const openMore = useCallback(() => setMoreOpen(true), []);
  const hideInlineLabels = !inlineHeaderLabels(size, panelOpen);
  const { linkedChat, chatExport, coordinated, move } = useChatExtras({
    data,
    dot,
    selection,
    showBotPanel,
    setSelection,
    hideExportLabel: hideInlineLabels,
    onMenuOpen: closeMore,
    menuRowStyle: styles.moreAction,
  });
  // A chat's pages belong to its own conversation; switching chats closes the sheets they opened.
  const linkedDraftId = linkedChat?.draftId ?? null;
  useEffect(() => {
    setLearningOpen(false);
    setTranscriptOpen(false);
  }, [linkedDraftId, dot.id]);
  const shownSelection = move.conversationOf(selection);
  const hasMoreActions = chatHasMenu(watch, linkedChat, transcript.visible);
  const header = useMemo(
    () => (
      <View style={styles.sourceHeader}>
        <BotsComposerSource value={source} onChange={changeSource} />
        <BotsComposerSourceError value={source} />
      </View>
    ),
    [changeSource, source],
  );
  return (
    <View style={styles.root} testID="bots-next-chat">
      <WindowControlsStrip testID="bots-next-chat-window-strip" />
      <View style={styles.header} testID="bots-next-chat-header">
        {onBack ? (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={BACK}
            onPress={onBack}
            accessibilityLabel={t("Back")}
            testID="bots-next-chat-back"
          />
        ) : null}
        <ChatFace dot={dot} status={status} />
        <View style={styles.names}>
          <Text variant="heading" numberOfLines={1}>
            {botName(dot, t("Unnamed bot"))}
          </Text>
          <ChatNote note={status.note} />
        </View>
        <ChatHeaderActions
          data={data}
          dot={dot}
          size={size}
          selection={selection}
          watch={watch}
          chat={linkedChat}
          chatExport={chatExport}
          panelOpen={panelOpen}
          hideLabels={hideInlineLabels}
          hasMenuActions={hasMoreActions}
          moreOpen={moreOpen}
          onOpenMore={openMore}
          onNewChat={newChat}
          onTogglePanel={togglePanel}
          onOpenLearning={openLearning}
          onOpenTranscript={openTranscript}
        />
      </View>
      <ChatMoreSheet
        visible={chatMoreVisible(size, moreOpen, hasMoreActions)}
        onClose={closeMore}
        watch={watch}
        data={data}
        dot={dot}
        chat={linkedChat}
        menuAction={chatExport.menuAction}
        onOpenLearning={openLearning}
        onOpenTranscript={openTranscript}
      />
      <ChatLearningSheet
        visible={learningOpen}
        onClose={closeLearning}
        data={data}
        dot={dot}
        chat={linkedChat}
        startChat={newChat}
      />
      <ChatTranscriptSheet
        visible={transcriptOpen}
        onClose={closeTranscript}
        data={data}
        dot={dot}
      />
      {chatExport.dialog}
      {chatExport.notice}
      {chatExport.space}
      {move.notice}
      {shownSelection ? (
        <BotsBrowserPanelContext.Provider value={browserPanel}>
          <BotsConversationPanel
            key={shownSelection.draftId}
            selection={shownSelection}
            active
            isCurrent={isCurrentChat}
            onDestination={receivePanelDestination}
            onClose={closeChat}
            openCompanion={(view) => openView(dot.id, view)}
            coordinated={coordinated}
            botName={dot.name}
            readAloud={dot.readAloud === true}
            voice={dot.voice}
            companion={watch.companion}
            deviceBrowser={deviceBrowserFor(dot)}
            hasBrowser={watch.hasBrowser}
            onCloseCompanion={watch.close}
            onCompanionTabChange={watch.setTab}
            onOpenComputerSettings={openComputerSettings}
          />
        </BotsBrowserPanelContext.Provider>
      ) : (
        <View style={styles.fill}>
          {dot.name.trim() ? null : (
            <View style={styles.nameNeeded} testID="bots-next-chat-name-needed">
              <Text accessibilityRole="alert" tone="muted">
                {t("Give this Bot a name before sending a message.")}
              </Text>
              {panelOpen ? null : (
                <Button size="sm" variant="outline" onPress={togglePanel}>
                  {t("Bot settings")}
                </Button>
              )}
            </View>
          )}
          {/* The composer and its quick actions sit at the bottom of the chat area, like any chat. */}
          <View style={styles.startDock}>
            <BotsStartComposer
              key={move.composer.key}
              move={move.composer.move}
              dot={dot}
              page={null}
              header={header}
              disabled={disabled}
              available={[available, move.composer.ready].includes(true)}
              prepareChat={prepareChat}
              getSnapshot={getSnapshot}
              change={repository.change}
              saveBot={saveBot}
              onDestination={receiveStartDestination}
              isCurrent={isCurrentChat}
              onChangeText={changeText}
              onOpenSettings={openSettings}
              textRequest={quickDraft.request}
              onTextRequestApplied={quickDraft.applied}
            />
            <BotQuickActions dot={dot} chats={data.chats} fill={quickDraft.fill} />
          </View>
        </View>
      )}
      {move.selector}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  names: { flex: 1, minWidth: theme.spacing[24] },
  actions: {
    flexShrink: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  fill: { flex: 1, minHeight: 0 },
  startDock: { marginTop: "auto" },
  // The Source row keeps clear space above the docked composer card.
  sourceHeader: { paddingBottom: theme.spacing[2] },
  moreSheet: { gap: theme.spacing[2], alignItems: "flex-start" },
  // Menu rows start on the sheet's content rail, like the visible header and the Workspace actions menu.
  moreAction: { paddingHorizontal: 0 },
  nameNeeded: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
}));
