import { ChordsQuickActions, useChordsBotScope } from "./extensions/index";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Text, View, type ScrollView as NativeScrollView } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Globe, MoreHorizontal, Trash2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ScrollView } from "@/components/ui/scroll-view";
import { isNative } from "@/constants/platform";
import { useRevealSection } from "./reveal-section";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
} from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Switch } from "@/components/ui/switch";
import { addDot, setDefaultSpace, setBotSpaceAccess } from "./actions";
import { PendingSpaceGrantActions, useSpaceGrants, type SpaceGrantPorts } from "./owner-approvals";
import { BotRunScheduleSetting, rememberBotRunSchedule } from "./run-schedule";
import { BotHandoffRuleSetting } from "./handoff-rules/setting";
import { resolveDotComputerServerId } from "./computer/resolve-computer";
import { DotMascot } from "./mascot";
import { CreateBotSheet, type CreateBotValues } from "./create-bot";
import { BotLookPicker } from "./bot-look-picker";
import { PetSettings } from "@/features/agent-session/bots/pets";
// Not the folder's index: that also loads the call hosts, with the age gate and its startup art.
import { IncomingCallSettingField } from "./phone-calls/incoming-setting";
import { useIncomingCallPrefsStore } from "./phone-calls/incoming-store";
import { SettingsSidebarShell } from "./settings-sidebar-shell";
import { BotSettingsPages, botSettingsPageFor, type BotSettingsPage } from "./settings/pages";
import { EditBotProjects } from "./project-headings/edit-bot-projects";
import { BotComputerList } from "./computer-list";
import { botsComputerSettingsKeys } from "./computer/computer-pane-keys";
import { useWorkingAgentBrowserId } from "./agent-browser";
import { BotConnectionSection } from "./settings/connection-section";
import { useBotSettingsCapabilities, type BotSettingsHostPort } from "./settings/bot-settings-host";
import { BotManageSection } from "./settings/manage-section";
import { duplicateBot, duplicateName } from "./settings/model";
import { useBotsRosterPreferences } from "./settings/roster-preferences";
import { BotStatusSection } from "./settings/status-section";
import { BotPlaybooksSection } from "./settings/playbooks-section";
import { BotCostSection } from "./cost-history/section";
import { PaneRows, PaneSurfaceProvider } from "./settings/pane-rows";
import { modelSummaryOf, voiceSummary } from "./settings/summaries";
import { keepsBotModelSetting } from "./model-selection";
import {
  canUseBotsSpace,
  botsWorkspaceTarget,
  type Dot,
  type DotChat,
  type DotsData,
  type Page,
  type BotsHostBinding,
  type BotsProvenance,
  type BotsProject,
} from "./model";
import type { BotPageReview, BotPage } from "@getpaseo/protocol/bot-pages";
import { useChordsStyles } from "./styles";
import { SpaceLinkRow } from "./space-link";
import { BotsPolicyControls } from "./capability-controls";
import { validBotsSource } from "./composer-source";
import { BotsComposerSource } from "./composer-source-row";
import { tx } from "./review-delegate";
import type { BotsChatSyncPorts } from "./chat-sync";
import type { BotsPersonFactsPort } from "./person-memory/panel";
import type { BotSpecialistMemory } from "@getpaseo/protocol/bot-knowledge";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { BotsPageRefreshResult } from "./actions";
import {
  isDeviceSpeechAvailable,
  useDeviceVoices,
  useHostKokoroVoices,
} from "@/features/voice/reply-speech";

const DeleteBotIcon = withUnistyles(Trash2, (theme) => ({
  color: theme.colors.foregroundMuted,
  size: theme.iconSize.md,
}));

/**
 * The card inset for content that is not a `SettingsRow` (the four capability switches keep their
 * own row component), so it lines up with the rows around it.
 */
const cardContent = StyleSheet.create((theme) => ({
  inset: { paddingHorizontal: theme.spacing[4], paddingVertical: theme.spacing[2] },
}));

const SHEET_SNAP_POINTS = ["100%"];
const COMPUTER_ONLY_HINTS = { "Runs on": "Computer" } as const;

export type SpecialistSettingsGroup =
  | "models"
  | "computer"
  | "spaces"
  | "capabilities"
  | "conversations";

export interface BotSettingsTools {
  memories?(): void;
  research?(): void;
  schedules?(): void;
  responsibilities?(): void;
  /**
   * The open chat's own sections (Scheduled & activity with its running count, Backups and
   * Conversations). Null when the bot has no chat on a connected computer, so the saved
   * bot's rows above stay as the fallback.
   */
  renderConnected?(input: {
    openSettings(group: SpecialistSettingsGroup): void;
    active: boolean;
  }): ReactNode;
  /**
   * The Bot's computer settings (workspace and browser, browser automation, files and terminals,
   * computer rules, history, Remote Desktop), shown inside the Computer section. Null/absent when
   * the host screen has none. `close` closes the settings bar or sheet before leaving for a workspace.
   */
  renderComputer?(input: { close(): void; section?: "rules" | "runtime" }): ReactNode;
  /**
   * The host-owned rows a Bot's own page shows (pause, notifications, activity, reset, grants).
   * Absent on a computer that does not advertise them, so the pane draws none of those rows.
   */
  settingsHost?: BotSettingsHostPort;
}

function SettingsGroupActivity({ children }: { children: ReactNode }) {
  return <RetainedPanelActivity active={usePanelVisible()}>{children}</RetainedPanelActivity>;
}

export interface DotsWorkspaceActions {
  change(update: (data: DotsData) => DotsData): boolean;
  createId(): string;
  specialistCreated?(dotId: string): void;
  confirm(input: {
    title: string;
    message: string;
    confirmLabel: string;
    destructive: boolean;
  }): Promise<boolean>;
  prepareChat(
    dot: Dot,
    task: string,
    page: Page | null,
    composer?: { draftId: string; initializeOnly: true },
  ): void | Promise<void>;
  renderComposer(
    dot: Dot,
    page: Page | null,
    header: ReactNode,
    onChangeText: (text: string) => void,
    context?: { openSettings(group: SpecialistSettingsGroup): void },
  ): ReactNode;
  history?(): void;
  mainMenu?(): void;
  schedules?(): void;
  save?(): void;
  exportPage?(page: Page): void;
  openChat?(chat: DotChat): void;
  /** Stop any running work and remove this chat's saved Chords link; Amble history remains. */
  deleteChat?(chat: DotChat): Promise<void>;
  /** Archive the host agent and hide this saved chat; Amble history remains. */
  archiveChat?(chat: DotChat): Promise<boolean>;
  /** Open the workspace this bot is working in. Hidden when the bot has no viewable workspace. */
  viewWorkspace?(dotId: string, browserId?: string): void;
  selectSpecialist?(dotId: string): void;
  continuePageChat?(chat: DotChat, dot: Dot, page: Page, task: string): void;
  openSource?(source: BotsProvenance): void;
  copyPageLink?(page: Page): void;
  hosts?: readonly { serverId: string; label: string; available: boolean }[];
  linkSpace?(spaceId: string, serverId: string): Promise<void>;
  importHostSpaces?(serverId: string): Promise<void>;
  sharePage?(page: Page): Promise<void>;
  loadLatestPage?(page: Page, expectedRemoteRevision?: number): Promise<void>;
  readLatestPage?(page: Page): Promise<BotPage>;
  canReplacePage?(page: Page): boolean;
  deleteHostPage?(page: Page): Promise<void>;
  refreshSpace?(spaceId: string): Promise<void>;
  reconcileSpace?(spaceId: string, isCurrent: () => boolean): Promise<BotsPageRefreshResult | null>;
  loadReviews?(spaceId: string): Promise<readonly BotPageReview[]>;
  decideReview?(
    binding: BotsHostBinding,
    review: BotPageReview,
    decision: "approve" | "decline",
  ): Promise<BotPageReview>;
  exportConversation?(chat: DotChat, spaceId: string): Promise<BotPageReview>;
  grantChatPages?(chat: DotChat, dot: Dot, mode: "read" | "write"): Promise<void>;
  setSpaceAccess?(dot: Dot, spaceId: string, enabled: boolean): Promise<void>;
  /** Spaces a computer holds for the Owner to approve; absent where it cannot be reached. */
  spaceGrants?: SpaceGrantPorts;
  deleteSpecialist?(dot: Dot): Promise<void>;
  profiles?: readonly { serverId: string; id: string; name: string }[];
  profileHostId?: string | null;
  selectProfileHost?(serverId: string): void;
  profileStatus?: string;
  renderModelPicker?(dot: Dot): ReactNode;
  renderPersona?(dot: Dot): ReactNode;
  /** Reads one computer's schedules for Scheduled & activity; null when it cannot answer. */
  loadSchedules?(serverId: string): Promise<ScheduleSummary[] | null>;
  /** Reads one conversation's saved memories for the Memories & research overview; null when it cannot answer. */
  loadMemories?(serverId: string, agentId: string): Promise<BotSpecialistMemory[] | null>;
  /** The Owner's shared person-level facts on a computer; absent where the app cannot reach one. */
  personFacts?: BotsPersonFactsPort;
  renderRuntimeControls?(): ReactNode;
  renderRestoreControls?(active: boolean): ReactNode;
  renderSharingControls?(dot: Dot, active: boolean): ReactNode;
  renderSharedSpecialists?(active: boolean): ReactNode;
  /**
   * The host-owned rows a Bot's own page shows (pause, notifications, activity, reset, grants).
   * Absent on a computer that does not advertise them, so the pane draws none of those rows.
   */
  settingsHost?: BotSettingsHostPort;
  chatSyncPorts?: BotsChatSyncPorts;
  settingsDot?(dotId: string | null): void;
  policyReady?: boolean;
  workspaceSettings?(): void;
  knowledge?(): void;
  responsibilities?(dotId: string, draftId: string): void;
  renderProjectTasks?(project: BotsProject, active: boolean): ReactNode;
  connections?(): void;
  /** Opens the selected computer's own Connections page in Settings. */
  computerConnections?(): void;
  computer?(dotId?: string): void;
  /** Put text into the live composer that `renderComposer` owns, keeping its draft owner. */
  insertComposerText?(dotId: string, text: string): void;
  /** Leave the bot's open chat so its start composer (a new task) shows. */
  newTask?(dotId: string): void;
  preparing?: boolean;
}

const MutedMoreHorizontal = withUnistyles(MoreHorizontal, (theme) => ({
  color: theme.colors.foregroundMuted,
}));
const editIcon = <MutedMoreHorizontal size={14} />;
function DotSettingsFooter({
  deleteNotice,
  accessNotice,
  close,
  remove,
  busy,
  actions,
}: {
  deleteNotice: string;
  accessNotice: string;
  close(): void;
  remove(): void;
  busy: boolean;
  /** Done and Delete; the grouped panel has neither here. */
  actions: boolean;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      {!!deleteNotice && (
        <Text accessibilityRole="alert" style={styles.error}>
          {deleteNotice}
        </Text>
      )}
      {!!accessNotice && (
        <Text accessibilityRole="alert" style={styles.error}>
          {accessNotice}
        </Text>
      )}
      {actions ? (
        <View style={styles.between}>
          <Button variant="default" onPress={close}>
            {t("Done")}
          </Button>
          <ToolbarButton
            label={t("bots.deleteBot", { defaultValue: "Delete bot" })}
            onPress={remove}
            disabled={busy}
            style={styles.botDeleteButton}
            tooltipSide="top"
          >
            <DeleteBotIcon />
          </ToolbarButton>
        </View>
      ) : null}
    </View>
  );
}

function computerLabel(
  t: TFunction,
  serverId: string | null,
  hosts: DotsWorkspaceActions["hosts"],
): string {
  if (!serverId) return t("No computer selected");
  return (
    hosts?.find((host) => host.serverId === serverId)?.label || t("Saved computer unavailable")
  );
}
// eslint-disable-next-line complexity -- Settings retains the existing model, space, capability and deletion states.
export function DotSettings({
  dot,
  data,
  actions,
  close,
  visible = true,
  initialGroup,
  initialGroupKey,
  placement = "sheet",
  tools,
  places,
  trail,
}: {
  dot: Dot;
  data: DotsData;
  actions: DotsWorkspaceActions;
  close(): void;
  visible?: boolean;
  initialGroup?: SpecialistSettingsGroup;
  /** Changes with each request, so asking again for the same group reopens it after it was collapsed. */
  initialGroupKey?: number;
  /**
   * `bar` is the settings bar beside the chat, like Project settings. `embedded` is the sections
   * alone, for a bar that has its own title and footer, such as a project's Coordinator.
   */
  placement?: "sheet" | "bar" | "embedded";
  /** Opens the bot's own Memories and Scheduled panels, where the host provides them. */
  tools?: BotSettingsTools;
  /**
   * Rows that open what the Bot has outside this form, each drawn in the section it belongs to.
   * With them the Bot's chats and schedules follow who it is, so they are reached without a
   * scroll to the foot of the form.
   */
  places?: { routines: ReactElement[]; knowledge: ReactElement[] };
  /** Shown last, after every section of the form: the upkeep panels. */
  trail?: ReactNode;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const deviceSpeechAvailable = useMemo(() => isDeviceSpeechAvailable(), []);
  const deviceOnlyVoices = useDeviceVoices();
  // Computer voices (Kokoro, OpenAI) read aloud through the bot's computer, so they work on any device.
  const hostVoices = useHostKokoroVoices(
    dot.profileBinding?.serverId ?? dot.modelBinding?.serverId,
  );
  const speechAvailable = deviceSpeechAvailable || hostVoices.length > 0;
  const deviceVoices = useMemo(
    () => [...hostVoices, ...(deviceSpeechAvailable ? deviceOnlyVoices : [])],
    [hostVoices, deviceOnlyVoices, deviceSpeechAvailable],
  );
  const voiceOptions = useMemo(
    () => [
      { id: "default", value: "", label: t("Device default") },
      ...deviceVoices.map((voice) => ({
        id: voice.id,
        value: voice.id,
        label: voice.label,
        description: voice.language,
      })),
    ],
    [deviceVoices, t],
  );
  const voiceDisplay = useMemo(() => {
    const chosen = deviceVoices.find((voice) => voice.id === dot.voice);
    if (chosen) return { label: chosen.label, description: chosen.language };
    return { label: dot.voice ? t("Saved voice not installed") : t("Device default") };
  }, [deviceVoices, dot.voice, t]);
  const [accessNotice, setAccessNotice] = useState("");
  const [deleteNotice, setDeleteNotice] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deletePending = useRef(false);
  const header = useMemo(() => ({ title: t("Bot settings") }), [t]);
  const grouped = placement === "bar";
  const [settingsPage, setSettingsPage] = useState<BotSettingsPage | null>(() =>
    grouped && initialGroup ? botSettingsPageFor[initialGroup] : null,
  );
  const [revealGroup, setRevealGroup] = useState(initialGroup);
  // The task list is not collapsible: asking for it scrolls to it. The count outlives the
  // one-shot group below, which is cleared on the next render.
  const [tasksRequest, setTasksRequest] = useState(0);
  const showGroup = useCallback(
    (group: SpecialistSettingsGroup) => {
      if (grouped) setSettingsPage(botSettingsPageFor[group]);
      else setRevealGroup(group);
      if (group === "conversations") setTasksRequest((count) => count + 1);
    },
    [grouped],
  );
  // A one-shot request permits a later failure to reveal a manually collapsed group.
  useEffect(() => {
    if (initialGroup) showGroup(initialGroup);
  }, [initialGroup, initialGroupKey, showGroup]);
  useEffect(() => {
    if (revealGroup) setRevealGroup(undefined);
  }, [revealGroup]);
  const tasksRef = useRef<View>(null);
  const contentRef = useRef<View>(null);
  const scrollRef = useRef<NativeScrollView>(null);
  const navigateSettings = useCallback((page: BotSettingsPage | null) => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setSettingsPage(page);
  }, []);
  useRevealSection(tasksRequest, { target: tasksRef, content: contentRef, scroll: scrollRef });
  // A phone's sheet keeps its scroll view to itself, so a sheet opened for the tasks brings its own.
  const [ownsSheetScroll] = useState(() => isNative && initialGroup === "conversations");
  const [changingAccess, setChangingAccess] = useState(false);
  const spaceGrants = useSpaceGrants(dot.id, actions.spaceGrants);
  const connectedSections =
    tools?.renderConnected?.({
      openSettings: showGroup,
      active: visible && (!grouped || settingsPage === "Sharing and work"),
    }) ?? null;
  const update = useCallback(
    (patch: Partial<Dot>) =>
      actions.change((current) => ({
        ...current,
        dots: current.dots.map((item) => (item.id === dot.id ? { ...item, ...patch } : item)),
      })),
    [actions, dot.id],
  );
  const space = data.spaces.find((item) => item.id === dot.spaceId);
  const computerServerId = resolveDotComputerServerId(dot, data.chats, data.runsOn);
  const displays = useMemo(
    () => ({
      space: { label: space?.name || t("No space") },
      computer: { label: computerLabel(t, computerServerId, actions.hosts) },
      profile: {
        label:
          actions.profiles?.find(
            (profile) =>
              profile.serverId === dot.profileBinding?.serverId &&
              profile.id === dot.profileBinding?.profileId,
          )?.name ||
          (dot.profileBinding ? t("Saved profile unavailable") : t("Choose in composer")),
      },
    }),
    [space, t, computerServerId, dot.profileBinding, actions.hosts, actions.profiles],
  );
  const options = useMemo(
    () => ({
      spaces: [
        { id: "none", value: "", label: t("No space") },
        ...data.spaces
          .filter((item) => canUseBotsSpace(dot, item.id))
          .map((item) => ({ id: item.id, value: item.id, label: item.name || t("Unnamed Space") })),
      ],
      hosts: (actions.hosts ?? []).map((host) => ({
        id: host.serverId,
        value: host.serverId,
        label: host.label,
      })),
      profiles: [
        { id: "none", value: "", label: t("Choose in composer") },
        ...(actions.profiles ?? []).map((profile) => ({
          id: `${profile.serverId}:${profile.id}`,
          value: `${profile.serverId}:${profile.id}`,
          label: profile.name,
        })),
      ],
    }),
    [t, data.spaces, dot, actions.hosts, actions.profiles],
  );
  const changeAccess = useCallback(
    (spaceId: string, enabled: boolean) => {
      if (!actions.setSpaceAccess) {
        actions.change((current) => setBotSpaceAccess(current, dot.id, spaceId, enabled));
        return;
      }
      setChangingAccess(true);
      setAccessNotice("");
      void actions
        .setSpaceAccess(dot, spaceId, enabled)
        .catch(() => {
          setRevealGroup("spaces");
          setAccessNotice(t("Access not updated. Reconnect and retry. DOTS_GRANT_FAILED"));
        })
        .finally(() => setChangingAccess(false));
    },
    [actions, dot, t],
  );
  const accessHandlers = useMemo(
    () =>
      new Map(
        data.spaces.map((item) => [item.id, (enabled: boolean) => changeAccess(item.id, enabled)]),
      ),
    [data.spaces, changeAccess],
  );
  const handlers = useMemo(
    () => ({
      name: (name: string) => update({ name }),
      identity: (identity: string) => update({ identity }),
      handoffNote: (handoffNote: string) =>
        update({ handoffNote: handoffNote.trim() ? handoffNote : undefined }),
      instructions: (instructions: string) => update({ instructions }),
      mascot: (mascot: string | undefined) => update({ mascot }),
      readAloud: (value: boolean) => update({ readAloud: value ? true : undefined }),
      voice: (value: string) => update({ voice: value || undefined }),
      space: (spaceId: string) => {
        actions.change((current) => setDefaultSpace(current, dot.id, spaceId || null));
        actions.change((current) => ({ ...current, selectedPageId: null }));
      },
      profile: (value: string) => {
        const profile = actions.profiles?.find((item) => `${item.serverId}:${item.id}` === value);
        update({
          profileBinding: profile ? { serverId: profile.serverId, profileId: profile.id } : null,
          ...(profile ? { modelBinding: null } : {}),
        });
      },
      remove: async () => {
        if (deletePending.current) return;
        deletePending.current = true;
        setDeleting(true);
        try {
          if (
            await actions.confirm({
              title: t("botsActions.deleteSpecialistTitle"),
              message: t("botsActions.deleteSpecialistMessage"),
              confirmLabel: t("botsActions.deleteSpecialistConfirm"),
              destructive: true,
            })
          ) {
            try {
              setDeleteNotice("");
              // The host removal deletes the schedules too; a local-only delete is refused.
              if (!actions.deleteSpecialist) throw new Error("DOTS_HOST_UNAVAILABLE");
              await actions.deleteSpecialist(dot);
              close();
            } catch {
              setDeleteNotice(t("botsActions.deleteSpecialistFailed"));
            }
          }
        } finally {
          deletePending.current = false;
          setDeleting(false);
        }
      },
    }),
    [actions, dot, update, close, t],
  );
  const modelHost = dot.modelBinding?.serverId ?? dot.profileBinding?.serverId;
  const modelHostName = actions.hosts?.find((host) => host.serverId === modelHost)?.label;
  // The computer that answers for this Bot's own rows: the one its model runs on, else its computer.
  const botServerId = modelHost ?? dot.computerBinding?.serverId ?? computerServerId ?? null;
  const costServerId = computerServerId ?? botServerId;
  const capabilities = useBotSettingsCapabilities(botServerId);
  const rosterPreferences = useBotsRosterPreferences();
  const ring = useIncomingCallPrefsStore((state) => state.settings[dot.id] === "ring");
  const [duplicateResult, setDuplicateResult] = useState<string | null>(null);
  const duplicate = useCallback(() => {
    const id = actions.createId();
    const name = duplicateName(dot.name);
    if (!actions.change((current) => duplicateBot(current, id, dot))) return;
    setDuplicateResult(name);
  }, [actions, dot]);
  let modelSummary = modelSummaryOf(dot, modelHostName);
  if (!dot.modelBinding && dot.profileBinding)
    modelSummary = [displays.profile.label, modelHostName || t("Saved computer unavailable")].join(
      " · ",
    );
  const modelSetting = keepsBotModelSetting(data, dot);
  let runsOnSummary: string | undefined = modelSummary;
  if (!modelSetting) runsOnSummary = computerServerId ? displays.computer.label : undefined;
  let spacesDescription = t("No Space");
  if (spaceGrants.pending.size) spacesDescription = t("botsActions.spaceWaiting");
  if (accessNotice) spacesDescription = t("Needs attention");
  else if (space) spacesDescription = t("Default: {{space}}", { space: displays.space.label });
  const footer = useMemo(
    () =>
      grouped && !deleteNotice && !accessNotice ? undefined : (
        <DotSettingsFooter
          deleteNotice={deleteNotice}
          accessNotice={accessNotice}
          close={close}
          remove={handlers.remove}
          busy={deleting || changingAccess}
          actions={!grouped}
        />
      ),
    [deleteNotice, accessNotice, close, handlers.remove, deleting, changingAccess, grouped],
  );
  const modelsFields = (
    <>
      {" "}
      <View style={styles.section}>
        {actions.renderModelPicker?.(dot)}
        {!!actions.profiles && (
          <SelectField
            label={t("Amble profile")}
            value={
              dot.profileBinding
                ? `${dot.profileBinding.serverId}:${dot.profileBinding.profileId}`
                : ""
            }
            selectedDisplay={displays.profile}
            placeholder={t("Choose an Amble profile")}
            emptyText={t("No configured profiles")}
            options={options.profiles}
            onChange={handlers.profile}
          />
        )}
        {!!actions.profileStatus && <Text style={styles.muted}>{actions.profileStatus}</Text>}
      </View>
    </>
  );
  let modelsRow: ReactNode = null;
  if (modelSetting && grouped)
    modelsRow = (
      <SettingsSection title={t("Models & profiles")} testID="bot-settings-models">
        {modelsFields}
      </SettingsSection>
    );
  else if (modelSetting)
    modelsRow = (
      <SettingsDisclosureRow
        title={t("Models & profiles")}
        description={modelSummary}
        initiallyOpen={revealGroup === "models"}
        testID="bot-settings-models"
      >
        <SettingsGroupActivity>{modelsFields}</SettingsGroupActivity>
      </SettingsDisclosureRow>
    );
  const computerSettings =
    tools?.renderComputer?.({ close, section: grouped ? "runtime" : undefined }) ?? null;
  const computerHint = computerServerId
    ? displays.computer.label
    : t(botsComputerSettingsKeys.startChat);
  const computerFields = (
    <View style={styles.section}>
      {actions.selectProfileHost && (
        <>
          <Text style={styles.muted}>{t("Models and profiles come from this computer.")}</Text>
          <BotComputerList
            hosts={options.hosts.map((host) => ({ serverId: host.value, label: host.label }))}
            selectedServerId={actions.profileHostId ?? dot.profileBinding?.serverId ?? null}
            onSelect={actions.selectProfileHost}
          />
        </>
      )}
      {computerSettings}
    </View>
  );
  const computerRow = grouped ? (
    <SettingsSection title={t("Computer")} testID="bot-settings-computer">
      {computerFields}
    </SettingsSection>
  ) : actions.selectProfileHost || computerSettings ? (
    <SettingsDisclosureRow
      title={t("Computer")}
      description={computerHint}
      initiallyOpen={revealGroup === "computer"}
      testID="bot-settings-computer"
    >
      <SettingsGroupActivity>{computerFields}</SettingsGroupActivity>
    </SettingsDisclosureRow>
  ) : (
    <SettingsRow label={t("Computer")} hint={computerHint} testID="bot-settings-computer" />
  );
  const openComputerSection = useCallback(() => showGroup("computer"), [showGroup]);
  const identitySection = (
    <SettingsSection title={t("This Bot")} heading={false} testID="bot-settings-identity">
      {placement !== "embedded" && (
        <BotLookPicker dotId={dot.id} choice={dot.mascot} onChange={handlers.mascot} />
      )}
      <PaneRows divided={false}>
        <SettingsRow
          label={t("Name")}
          hint={!dot.name.trim() ? t("Name the Bot first.") : undefined}
          layout="stacked"
          testID="bot-settings-name"
        >
          <FormTextInput
            accessibilityLabel={t("Specialist name")}
            initialValue={dot.name}
            autoFocus={!dot.name.trim()}
            maxLength={160}
            onChangeText={handlers.name}
          />
        </SettingsRow>
        <SettingsRow label={t("Title")} layout="stacked" testID="bot-settings-title">
          <FormTextInput
            accessibilityLabel={t("Title")}
            initialValue={dot.identity ?? ""}
            maxLength={160}
            onChangeText={handlers.identity}
          />
        </SettingsRow>
        <SettingsRow
          label={tx(t, "noteLabel")}
          hint={tx(t, "noteHint")}
          layout="stacked"
          testID="bot-settings-handoff-note"
        >
          <FormTextInput
            accessibilityLabel={tx(t, "noteLabel")}
            initialValue={dot.handoffNote ?? ""}
            maxLength={120}
            onChangeText={handlers.handoffNote}
          />
        </SettingsRow>
        <SettingsRow label={t("Instructions")} layout="stacked" testID="bot-settings-instructions">
          <FormTextInput
            accessibilityLabel={t("Specialist instructions")}
            initialValue={dot.instructions}
            maxLength={16000}
            multiline
            style={styles.instructions}
            onChangeText={handlers.instructions}
          />
        </SettingsRow>
        {placement !== "embedded" && !grouped && (
          <SettingsDisclosureRow
            title={t("Appearance")}
            description={t("Its pet, and how it behaves on this device")}
            testID="bot-settings-appearance"
          >
            <SettingsGroupActivity>
              <PetSettings choice={dot.mascot} botId={dot.id} />
            </SettingsGroupActivity>
          </SettingsDisclosureRow>
        )}
      </PaneRows>
    </SettingsSection>
  );
  const spacesFields = (
    <>
      {" "}
      <View style={styles.section}>
        <SelectField
          label={t("Default Space")}
          value={dot.spaceId ?? ""}
          selectedDisplay={displays.space}
          placeholder={t("Choose a Space")}
          emptyText={t("No Spaces")}
          options={options.spaces}
          onChange={handlers.space}
        />
        <Text style={styles.title}>{t("Authorized Spaces")}</Text>
        {/* eslint-disable react/jsx-max-depth -- the disclosure body keeps its activity wrapper, view and row together */}
        {data.spaces.map((item) => (
          <View key={item.id}>
            <View style={styles.between}>
              <Text style={styles.text}>{item.name || t("Unnamed Space")}</Text>
              <Switch
                accessibilityLabel={t("Allow Space: {{name}}", {
                  name: item.name || t("Unnamed Space"),
                })}
                value={canUseBotsSpace(dot, item.id)}
                disabled={changingAccess || spaceGrants.pending.has(item.id)}
                onValueChange={accessHandlers.get(item.id)}
              />
            </View>
            {spaceGrants.pending.has(item.id) && (
              <PendingSpaceGrantActions
                grant={spaceGrants.pending.get(item.id)!}
                busy={spaceGrants.busy}
                onDecide={spaceGrants.decide}
              />
            )}
            {canUseBotsSpace(dot, item.id) && !item.hostBinding && (
              <SpaceLinkRow spaceId={item.id} serverId={computerServerId} actions={actions} />
            )}
          </View>
        ))}
        {/* eslint-enable react/jsx-max-depth */}
        {spaceGrants.error && (
          <Text style={styles.muted} accessibilityRole="alert">
            {t("Not applied. It may have expired or changed.")} ({spaceGrants.error})
          </Text>
        )}
        <Text style={styles.muted}>
          {t("Saves go to the default Space. Allowing a device-only Space doesn't share it.")}
        </Text>
        {!data.spaces.length && <Text style={styles.muted}>{t("Create a Space first.")}</Text>}
      </View>
    </>
  );
  const spacesRow = grouped ? (
    <SettingsSection title={t("Spaces")} testID="bot-settings-spaces">
      {spacesFields}
    </SettingsSection>
  ) : (
    <SettingsDisclosureRow
      title={t("Spaces")}
      description={spacesDescription}
      initiallyOpen={revealGroup === "spaces"}
      testID="bot-settings-spaces"
    >
      <SettingsGroupActivity>{spacesFields}</SettingsGroupActivity>
    </SettingsDisclosureRow>
  );
  const voiceFields = (
    <>
      {" "}
      <SettingsRow
        label={t("Read answers aloud")}
        hint={
          speechAvailable ? t("On this device.") : t("Needs the Amble desktop app or a browser.")
        }
        testID="bot-settings-read-aloud"
      >
        <Switch
          accessibilityLabel={t("Read answers aloud")}
          disabled={!speechAvailable}
          value={speechAvailable && dot.readAloud === true}
          onValueChange={handlers.readAloud}
        />
      </SettingsRow>
      {speechAvailable ? (
        <SelectField
          label={t("Voice")}
          value={dot.voice ?? ""}
          selectedDisplay={voiceDisplay}
          placeholder={t("Device default")}
          emptyText={t("No voices installed")}
          options={voiceOptions}
          onChange={handlers.voice}
          searchable
        />
      ) : null}
      <IncomingCallSettingField botId={dot.id} />
    </>
  );
  const voiceRow = grouped ? (
    <SettingsSection title={t("Voice and calls")} testID="bot-settings-voice">
      {voiceFields}
    </SettingsSection>
  ) : (
    <SettingsDisclosureRow
      title={t("Voice")}
      description={voiceSummary({
        speechAvailable,
        readAloud: dot.readAloud === true,
        voiceLabel: voiceDisplay.label,
        ring,
      })}
      testID="bot-settings-voice"
    >
      {voiceFields}
    </SettingsDisclosureRow>
  );
  const chatsSection = connectedSections ? (
    <View ref={tasksRef} collapsable={false} testID="bot-settings-tasks-group">
      <SettingsSection title={t("Chats and schedules")} testID="bot-settings-chats-section">
        {connectedSections}
      </SettingsSection>
    </View>
  ) : null;
  // A grouped page boxes its rows like the overview and the capability switches.
  const RowGroup = grouped ? SettingsCard : PaneRows;
  const rulesSection = (
    <SettingsSection
      title={t(grouped ? "Capabilities" : "Permissions")}
      testID="bot-settings-permissions"
    >
      <SettingsCard>
        <View style={cardContent.inset}>
          <BotsPolicyControls data={data} actions={actions} dot={dot} heading={false} />
        </View>
      </SettingsCard>
      {grouped ? tools?.renderComputer?.({ close, section: "rules" }) : null}
      <RowGroup>
        {!grouped ? (
          <SettingsDetailRow
            label={t("Computer rules")}
            hint={t("What this Bot may do on its computer, and what it must ask first.")}
            onPress={openComputerSection}
            testID="bot-settings-rules"
          />
        ) : null}
      </RowGroup>
    </SettingsSection>
  );
  const permissionsSection = (
    <>
      {rulesSection}
      <BotHandoffRuleSetting botId={dot.id} serverId={botServerId ?? ""} bots={data.dots} />
    </>
  );
  const routineSection = (
    <SettingsSection title={t("When it runs without you")} testID="bot-settings-routines">
      <PaneRows>
        <View style={cardContent.inset}>
          <BotRunScheduleSetting
            dotId={dot.id}
            serverId={
              dot.modelBinding?.serverId ??
              dot.profileBinding?.serverId ??
              dot.computerBinding?.serverId ??
              ""
            }
          />
        </View>
        {places?.routines}
      </PaneRows>
    </SettingsSection>
  );
  const managementSection = (
    <PaneRows>
      <BotManageSection
        dot={dot}
        preferences={rosterPreferences}
        capabilities={capabilities}
        port={tools?.settingsHost}
        onDuplicate={duplicate}
        duplicateResult={duplicateResult}
      />
    </PaneRows>
  );
  const content = (
    <PaneSurfaceProvider>
      <View key={dot.id} ref={contentRef} collapsable={false} style={styles.section}>
        {identitySection}
        <BotPlaybooksSection dot={dot} data={data} serverId={botServerId} />
        {places ? chatsSection : null}
        <BotStatusSection capabilities={capabilities} port={tools?.settingsHost} />
        {actions.renderSharingControls?.(dot, visible)}
        {permissionsSection}
        <SettingsSection title={t("Where it runs")} testID="bot-settings-runs">
          <PaneRows>
            {modelsRow}
            {computerRow}
          </PaneRows>
        </SettingsSection>
        <BotCostSection botId={dot.id} serverId={costServerId} />
        <BotConnectionSection dot={dot} serverId={botServerId} />
        <SettingsSection title={t("What it works on")} testID="bot-settings-context">
          <PaneRows>
            {places?.knowledge}
            {spacesRow}
            <EditBotProjects
              dotId={dot.id}
              data={data}
              change={actions.change}
              createId={actions.createId}
            />
            {(tools?.memories ?? tools?.research) && (
              <SettingsDetailRow
                label={t("Memories & research")}
                hint={t("What it remembers, what it learned, and where it reads from.")}
                onPress={(tools.memories ?? tools.research) as () => void}
                testID="bot-settings-memories-open"
              />
            )}
          </PaneRows>
        </SettingsSection>
        {routineSection}
        <SettingsSection title={t("How it speaks")} testID="bot-settings-voice-section">
          <PaneRows>{voiceRow}</PaneRows>
        </SettingsSection>
        {places ? null : chatsSection}
        {managementSection}
        {trail}
      </View>
    </PaneSurfaceProvider>
  );
  if (placement === "embedded") return content;
  if (grouped) {
    return (
      <SettingsSidebarShell
        title={settingsPage ? t(settingsPage) : t("Bot settings")}
        back={
          settingsPage
            ? { label: t("Back to Bot settings"), onPress: () => navigateSettings(null) }
            : undefined
        }
        testID="bot-settings-pane"
        footer={footer}
        scrollRef={scrollRef}
      >
        <PaneSurfaceProvider>
          <BotSettingsPages
            dot={dot}
            page={settingsPage}
            onPage={navigateSettings}
            deleteBot={handlers.remove}
            busy={deleting || changingAccess}
            contentRef={contentRef}
            summaries={{
              "Sharing and work": spacesDescription,
              "Runs on": runsOnSummary,
            }}
            hints={modelSetting ? undefined : COMPUTER_ONLY_HINTS}
            pages={{
              Profile: (
                <>
                  {identitySection}
                  <BotPlaybooksSection dot={dot} data={data} serverId={botServerId} />
                  <PetSettings choice={dot.mascot} botId={dot.id} />
                  {voiceRow}
                  <BotStatusSection capabilities={capabilities} port={tools?.settingsHost} />
                </>
              ),
              Abilities: (
                <>
                  {permissionsSection}
                  <BotConnectionSection dot={dot} serverId={botServerId} />
                  <SettingsSection title={t("Memory and research")}>
                    <SettingsCard>
                      {places?.knowledge}
                      {(tools?.memories ?? tools?.research) && (
                        <SettingsDetailRow
                          label={t("Memories & research")}
                          onPress={(tools.memories ?? tools.research) as () => void}
                          testID="bot-settings-memories-open"
                        />
                      )}
                    </SettingsCard>
                  </SettingsSection>
                </>
              ),
              "Sharing and work": (
                <>
                  {spacesRow}
                  <EditBotProjects
                    inline
                    dotId={dot.id}
                    data={data}
                    change={actions.change}
                    createId={actions.createId}
                  />
                  {actions.renderSharingControls?.(
                    dot,
                    visible && settingsPage === "Sharing and work",
                  )}
                  {chatsSection}
                  {routineSection}
                  {managementSection}
                  {trail}
                </>
              ),
              "Runs on": (
                <>
                  {computerRow}
                  {modelsRow}
                  <BotCostSection botId={dot.id} serverId={costServerId} />
                </>
              ),
            }}
          />
        </PaneSurfaceProvider>
      </SettingsSidebarShell>
    );
  }
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={close}
      header={header}
      footer={footer}
      snapPoints={SHEET_SNAP_POINTS}
      scrollable={!ownsSheetScroll}
    >
      {ownsSheetScroll ? (
        // eslint-disable-next-line react/jsx-max-depth -- the sheet's own scroll view around the body
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </AdaptiveModalSheet>
  );
}

/** Identity-led new-conversation layout; configuration lives in its dialog. */
export function Specialists({
  data,
  actions,
  edit,
}: {
  data: DotsData;
  actions: DotsWorkspaceActions;
  edit(id: string, group?: SpecialistSettingsGroup): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [pluginNotices, setPluginNotices] = useState<Record<string, string>>({});
  const dot = data.dots.find((item) => item.id === data.selectedDotId);
  const pluginScope = useChordsBotScope(dot, data.chats);
  const workspace = dot ? botsWorkspaceTarget(data, dot) : null;
  const source = dot ? (data.taskSources?.[dot.id] ?? "") : "";
  const browserId = useWorkingAgentBrowserId(workspace);
  const [creatingBot, setCreatingBot] = useState(false);
  const [createSession, setCreateSession] = useState(0);
  const newBot = useCallback(() => {
    setCreateSession((session) => session + 1);
    setCreatingBot(true);
  }, []);
  const closeCreate = useCallback(() => setCreatingBot(false), []);
  const createBot = useCallback(
    (initial: CreateBotValues) => {
      const id = actions.createId();
      if (!actions.change((current) => addDot(current, id, initial))) return;
      if (initial.runSchedule) void rememberBotRunSchedule(id, initial.runSchedule);
      setCreatingBot(false);
      actions.specialistCreated?.(id);
      actions.settingsDot?.(null);
    },
    [actions],
  );
  const handlers = useMemo(
    () => ({
      edit: () => {
        if (dot) edit(dot.id);
      },
      openSettings: (group: SpecialistSettingsGroup) => {
        if (dot) edit(dot.id, group);
      },
      viewBrowser: () => {
        if (dot && workspace && browserId) actions.viewWorkspace?.(dot.id, browserId);
      },
      task: (text: string) => {
        if (dot)
          actions.change((current) => ({
            ...current,
            tasks: { ...current.tasks, [dot.id]: text },
          }));
      },
      source: (text: string) => {
        if (dot)
          actions.change((current) => ({
            ...current,
            taskSources: { ...current.taskSources, [dot.id]: text },
          }));
      },
    }),
    [dot, edit, actions, workspace, browserId],
  );
  const fillDraft = useCallback(
    (text: string) => {
      if (!dot) return;
      if (text.length > 16000) {
        setPluginNotices((current) => ({
          ...current,
          [dot.id]: t("This draft exceeds 16,000 characters. CHORDS_EXTENSION_INVALID"),
        }));
        return;
      }
      setPluginNotices((current) => ({ ...current, [dot.id]: "" }));
      actions.insertComposerText?.(dot.id, text);
    },
    [dot, actions, t],
  );
  if (!dot)
    return (
      <>
        <View style={styles.landing}>
          <Text style={styles.heroTitle}>{t("Bots")}</Text>
          <Text style={styles.muted}>
            {t("Create a bot and tell it what to do. Add a computer, Space or schedule later.")}
          </Text>
          <View style={styles.row}>
            <Button onPress={newBot}>{t("bots.newBot", { defaultValue: "New bot" })}</Button>
          </View>
        </View>
        <CreateBotSheet
          key={createSession}
          visible={creatingBot}
          onClose={closeCreate}
          create={createBot}
          hosts={actions.hosts}
          spaces={data.spaces}
          defaultPolicy={data.policy}
        />
      </>
    );
  return (
    <View key={dot.id} style={styles.conversationLanding} testID="bot-conversation-landing">
      <View style={styles.persona}>
        {actions.renderPersona ? actions.renderPersona(dot) : <DotMascot identity={dot.id} />}
        <Text style={styles.heroTitle} accessibilityRole="header">
          {dot.name.trim() || t("Unnamed bot")}
        </Text>
        <View style={styles.row}>
          {browserId ? (
            <Button
              variant="ghost"
              size={compact ? "md" : "sm"}
              leftIcon={Globe}
              accessibilityLabel={t("View {{name}}'s browser", {
                name: dot.name || t("specialist"),
              })}
              onPress={handlers.viewBrowser}
            >
              {t("View browser")}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size={compact ? "md" : "sm"}
            trailing={editIcon}
            onPress={handlers.edit}
          >
            {dot.name.trim() ? t("Edit specialist") : t("Name bot")}
          </Button>
        </View>
      </View>
      <View style={styles.composerDock}>
        {actions.renderComposer(
          dot,
          null,
          <BotsComposerSource key={dot.id} value={source} onChange={handlers.source} />,
          handlers.task,
          { openSettings: handlers.openSettings },
        )}
        {!validBotsSource(source) && (
          <Text accessibilityRole="alert" style={styles.error}>
            {t("Enter a complete http or https source URL.")}
          </Text>
        )}
        {!dot.name.trim() && (
          <Text style={styles.muted}>
            {t("Name this bot in settings before preparing a chat.")}
          </Text>
        )}
        <ChordsQuickActions
          scope={pluginScope}
          fillDraft={fillDraft}
          style={[styles.suggestions, compact && styles.compactSuggestions]}
        />
        {!!pluginNotices[dot.id] && (
          <Text accessibilityRole="alert" style={styles.error}>
            {pluginNotices[dot.id]}
          </Text>
        )}
        {data.chats.length >= 512 && (
          <Text style={styles.muted}>
            {t(
              "The 512 saved chat links are full. Clear chat links in Bots settings to start another. Existing conversations stay in History.",
            )}
          </Text>
        )}
      </View>
      <CreateBotSheet
        visible={creatingBot}
        onClose={closeCreate}
        create={createBot}
        hosts={actions.hosts}
        spaces={data.spaces}
        defaultPolicy={data.policy}
      />
    </View>
  );
}
