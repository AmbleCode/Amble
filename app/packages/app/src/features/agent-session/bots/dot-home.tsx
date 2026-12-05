import { ChordsQuickActions, useChordsBotScope } from "./extensions/index";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Text, View, type ScrollView as NativeScrollView } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { Globe, MoreHorizontal, Link2, X, Trash2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { Button } from "@/components/ui/button";
import { ToolbarButton } from "@/components/ui/pane-content-toolbar";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { ScrollView } from "@/components/ui/scroll-view";
import { isNative } from "@/constants/platform";
import { useRevealSection } from "./reveal-section";
import { SettingsRow } from "@/components/settings";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { Switch } from "@/components/ui/switch";
import { addDot, setDefaultSpace, setBotSpaceAccess } from "./actions";
import { BotRunScheduleSetting, rememberBotRunSchedule } from "./run-schedule";
import { resolveDotComputerServerId } from "./computer/resolve-computer";
import { DotMascot } from "./mascot";
import { BotSettingsGroupTitle, BotSettingsLinkList } from "./bot-settings-pane";
import { CreateBotSheet, type CreateBotValues } from "./create-bot";
import { BotLookPicker } from "./bot-look-picker";
import { PetSettings } from "@/features/agent-session/bots/pets";
// Not the folder's index: that also loads the call hosts, with the age gate and its startup art.
import { IncomingCallSettingField } from "./phone-calls/incoming-setting";
import { SettingsSidebarShell } from "./settings-sidebar-shell";
import { EditBotProjects } from "./project-headings/edit-bot-projects";
import { BotComputerList } from "./computer-list";
import { botsComputerSettingsKeys } from "./computer/computer-pane-keys";
import { useWorkingAgentBrowserId } from "./agent-browser";
import {
  canUseBotsSpace,
  SONG_CAPABILITIES,
  botsWorkspaceTarget,
  type Dot,
  type DotChat,
  type DotsData,
  type Page,
  type BotsHostBinding,
  type BotsProvenance,
  type BotsProject,
} from "./model";
import type { SongPageReview, SongPage } from "@getpaseo/protocol/song-pages";
import { useChordsStyles } from "./styles";
import { BotsPolicyControls } from "./capability-controls";
import { validBotsSource } from "./composer-source";
import type { BotsChatSyncPorts } from "./chat-sync";
import type { BotsPersonFactsPort } from "./person-memory/panel";
import type { SongSpecialistMemory } from "@getpaseo/protocol/song-knowledge";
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

function BotsComposerSource({ value, onChange }: { value: string; onChange(value: string): void }) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [open, setOpen] = useState(Boolean(value));
  const toggle = useCallback(() => setOpen((current) => !current), []);
  const remove = useCallback(() => {
    onChange("");
    setOpen(false);
  }, [onChange]);
  const removeButton = useMemo(
    () => (
      <Button
        size={compact ? "md" : "sm"}
        variant="ghost"
        leftIcon={X}
        accessibilityLabel={t("Remove source")}
        onPress={remove}
      />
    ),
    [remove, t, compact],
  );
  return (
    <View style={styles.section}>
      {open || value ? (
        <Field label={t("Source")} trailing={removeButton}>
          <FormTextInput
            accessibilityLabel={t("Source page URL")}
            initialValue={value}
            maxLength={2048}
            onChangeText={onChange}
            autoCapitalize="none"
            keyboardType="url"
            placeholder="https://example.com/page"
          />
        </Field>
      ) : (
        <Button
          size={compact ? "md" : "sm"}
          variant="ghost"
          leftIcon={Link2}
          accessibilityLabel={t("Add source page link")}
          onPress={toggle}
        >
          {t("Source")}
        </Button>
      )}
    </View>
  );
}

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
  renderConnected?(input: { openSettings(group: SpecialistSettingsGroup): void }): ReactNode;
  /**
   * The Bot's computer settings (workspace and browser, browser automation, files and terminals,
   * computer rules, history, Remote Desktop), shown inside the Computer section. Null/absent when
   * the host screen has none. `close` closes the settings bar or sheet before leaving for a workspace.
   */
  renderComputer?(input: { close(): void }): ReactNode;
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
  readLatestPage?(page: Page): Promise<SongPage>;
  canReplacePage?(page: Page): boolean;
  deleteHostPage?(page: Page): Promise<void>;
  refreshSpace?(spaceId: string): Promise<void>;
  reconcileSpace?(spaceId: string, isCurrent: () => boolean): Promise<BotsPageRefreshResult | null>;
  loadReviews?(spaceId: string): Promise<readonly SongPageReview[]>;
  decideReview?(
    binding: BotsHostBinding,
    review: SongPageReview,
    decision: "approve" | "decline",
  ): Promise<SongPageReview>;
  exportConversation?(chat: DotChat, spaceId: string): Promise<SongPageReview>;
  grantChatPages?(chat: DotChat, dot: Dot, mode: "read" | "write"): Promise<void>;
  setSpaceAccess?(dot: Dot, spaceId: string, enabled: boolean): Promise<void>;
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
  loadMemories?(serverId: string, agentId: string): Promise<SongSpecialistMemory[] | null>;
  /** The Owner's shared person-level facts on a computer; absent where the app cannot reach one. */
  personFacts?: BotsPersonFactsPort;
  renderRuntimeControls?(): ReactNode;
  renderRestoreControls?(active: boolean): ReactNode;
  renderSharingControls?(dot: Dot, active: boolean): ReactNode;
  renderSharedSpecialists?(active: boolean): ReactNode;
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
}: {
  deleteNotice: string;
  accessNotice: string;
  close(): void;
  remove(): void;
  busy: boolean;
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
      <View style={styles.between}>
        <Button variant="default" onPress={close}>
          {t("Done")}
        </Button>
        <ToolbarButton
          label={t("musicBots.deleteBot", { defaultValue: "Delete bot" })}
          onPress={remove}
          disabled={busy}
          style={styles.botDeleteButton}
          tooltipSide="top"
        >
          <DeleteBotIcon />
        </ToolbarButton>
      </View>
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
  const header = useMemo(() => ({ title: t("Specialist settings") }), [t]);
  const [revealGroup, setRevealGroup] = useState(initialGroup);
  // The task list is not collapsible: asking for it scrolls to it. The count outlives the
  // one-shot group below, which is cleared on the next render.
  const [tasksRequest, setTasksRequest] = useState(0);
  const showGroup = useCallback((group: SpecialistSettingsGroup) => {
    setRevealGroup(group);
    if (group === "conversations") setTasksRequest((count) => count + 1);
  }, []);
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
  useRevealSection(tasksRequest, { target: tasksRef, content: contentRef, scroll: scrollRef });
  // A phone's sheet keeps its scroll view to itself, so a sheet opened for the tasks brings its own.
  const [ownsSheetScroll] = useState(() => isNative && initialGroup === "conversations");
  const [changingAccess, setChangingAccess] = useState(false);
  const connectedSections = tools?.renderConnected?.({ openSettings: showGroup }) ?? null;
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
          setAccessNotice(
            t(
              "Could not update existing chat access. Reconnect the linked computers before retrying. DOTS_GRANT_FAILED",
            ),
          );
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
  const capabilityCount = SONG_CAPABILITIES.filter((key) => dot.policy?.[key]).length;
  const modelHost = dot.modelBinding?.serverId ?? dot.profileBinding?.serverId;
  const modelHostName = actions.hosts?.find((host) => host.serverId === modelHost)?.label;
  let modelSummary = t("Choose in composer");
  if (dot.modelBinding)
    modelSummary = [
      dot.modelBinding.model || t("Provider default model"),
      modelHostName || t("Saved computer unavailable"),
    ].join(" · ");
  else if (dot.profileBinding)
    modelSummary = [displays.profile.label, modelHostName || t("Saved computer unavailable")].join(
      " · ",
    );
  let spacesDescription = t("No Space");
  if (accessNotice) spacesDescription = t("Needs attention");
  else if (space) spacesDescription = t("Default: {{space}}", { space: displays.space.label });
  let capabilitiesDescription = t("All off");
  if (actions.policyReady === false)
    capabilitiesDescription = t("Unavailable until chat handoff is ready");
  else if (capabilityCount)
    capabilitiesDescription = t("{{count}} of 4 on", { count: capabilityCount });
  const footer = useMemo(
    () => (
      <DotSettingsFooter
        deleteNotice={deleteNotice}
        accessNotice={accessNotice}
        close={close}
        remove={handlers.remove}
        busy={deleting || changingAccess}
      />
    ),
    [deleteNotice, accessNotice, close, handlers.remove, deleting, changingAccess],
  );
  const modelsRow = (
    <SettingsDisclosureRow
      title={t("Models & profiles")}
      description={modelSummary}
      initiallyOpen={revealGroup === "models"}
      testID="song-settings-models"
    >
      <SettingsGroupActivity>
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
      </SettingsGroupActivity>
    </SettingsDisclosureRow>
  );
  const computerSettings = tools?.renderComputer?.({ close }) ?? null;
  const computerHint = computerServerId
    ? displays.computer.label
    : t(botsComputerSettingsKeys.startChat);
  const computerRow =
    actions.selectProfileHost || computerSettings ? (
      <SettingsDisclosureRow
        title={t("Computer")}
        description={computerHint}
        initiallyOpen={revealGroup === "computer"}
        testID="song-settings-computer"
      >
        <SettingsGroupActivity>
          <View style={styles.section}>
            {actions.selectProfileHost && (
              <>
                <Text style={styles.muted}>
                  {t("Models and profiles for this bot come from the selected computer.")}
                </Text>
                <BotComputerList
                  hosts={options.hosts.map((host) => ({ serverId: host.value, label: host.label }))}
                  selectedServerId={actions.profileHostId ?? dot.profileBinding?.serverId ?? null}
                  onSelect={actions.selectProfileHost}
                />
              </>
            )}
            {computerSettings}
          </View>
        </SettingsGroupActivity>
      </SettingsDisclosureRow>
    ) : (
      <SettingsRow label={t("Computer")} hint={computerHint} testID="song-settings-computer" />
    );
  // The bar beside the chat leaves the model to the composer and leads with the computer.
  const bar = placement === "bar";
  const content = (
    <View key={dot.id} ref={contentRef} collapsable={false} style={styles.section}>
      {placement !== "embedded" && (
        <BotLookPicker dotId={dot.id} choice={dot.mascot} onChange={handlers.mascot} />
      )}
      {placement !== "embedded" && <PetSettings choice={dot.mascot} botId={dot.id} />}
      <Field
        label={t("Name")}
        hint={
          !dot.name.trim() ? t("Give this specialist a name before preparing a chat.") : undefined
        }
      >
        <FormTextInput
          accessibilityLabel={t("Specialist name")}
          initialValue={dot.name}
          autoFocus={!dot.name.trim()}
          maxLength={160}
          onChangeText={handlers.name}
        />
      </Field>
      <Field label={t("Role and instructions")}>
        <FormTextInput
          accessibilityLabel={t("Specialist instructions")}
          initialValue={dot.instructions}
          maxLength={16000}
          multiline
          style={styles.instructions}
          onChangeText={handlers.instructions}
        />
      </Field>
      {actions.renderSharingControls?.(dot, visible)}
      {bar ? (
        <>
          <BotSettingsGroupTitle>{t("Computer")}</BotSettingsGroupTitle>
          {computerRow}
        </>
      ) : (
        <>
          <BotSettingsGroupTitle>{t("Model")}</BotSettingsGroupTitle>
          {modelsRow}
        </>
      )}
      <BotSettingsGroupTitle>{t("Context")}</BotSettingsGroupTitle>
      <SettingsDisclosureRow
        title={t("Spaces")}
        description={spacesDescription}
        initiallyOpen={revealGroup === "spaces"}
        testID="song-settings-spaces"
      >
        <SettingsGroupActivity>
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
            {data.spaces.map((item) => (
              <View key={item.id}>
                <View style={styles.between}>
                  <Text style={styles.text}>{item.name || t("Unnamed Space")}</Text>
                  <Switch
                    accessibilityLabel={t("Allow Space: {{name}}", {
                      name: item.name || t("Unnamed Space"),
                    })}
                    value={canUseBotsSpace(dot, item.id)}
                    disabled={changingAccess}
                    onValueChange={accessHandlers.get(item.id)}
                  />
                </View>
                {canUseBotsSpace(dot, item.id) && !item.hostBinding && (
                  <SpaceLinkRow
                    spaceId={item.id}
                    serverId={resolveDotComputerServerId(dot, data.chats, data.runsOn)}
                    linkSpace={actions.linkSpace}
                  />
                )}
              </View>
            ))}
            <Text style={styles.muted}>
              {t(
                "The default Space is the save destination. Authorizing a device-only Space does not share it with a computer.",
              )}
            </Text>
            {!data.spaces.length && (
              <Text style={styles.muted}>
                {t("Create a Space before choosing a default destination.")}
              </Text>
            )}
          </View>
        </SettingsGroupActivity>
      </SettingsDisclosureRow>
      <EditBotProjects
        dotId={dot.id}
        data={data}
        change={actions.change}
        createId={actions.createId}
      />
      {(tools?.memories ?? tools?.research) && (
        <BotSettingsLinkList
          testIDPrefix="song-settings-memories"
          rows={[
            {
              id: "open",
              label: t("Memories & research"),
              onPress: (tools.memories ?? tools.research) as () => void,
            },
          ]}
        />
      )}
      <BotSettingsGroupTitle>{t("Voice")}</BotSettingsGroupTitle>
      <View style={styles.between} testID="song-settings-read-aloud">
        <View style={styles.flexOne}>
          <Text style={styles.text}>{t("Read answers aloud")}</Text>
          <Text style={styles.muted}>
            {speechAvailable
              ? t(
                  "Speaks new replies from this bot on this device as they arrive. Press the speaker on a reply to hear it any time.",
                )
              : t(
                  "Reading aloud is not available on this device. Use the Amble desktop app or a browser.",
                )}
          </Text>
        </View>
        <Switch
          accessibilityLabel={t("Read answers aloud")}
          disabled={!speechAvailable}
          value={speechAvailable && dot.readAloud === true}
          onValueChange={handlers.readAloud}
        />
      </View>
      {speechAvailable ? (
        <View testID="song-settings-voice">
          <SelectField
            label={t("Voice")}
            value={dot.voice ?? ""}
            selectedDisplay={voiceDisplay}
            placeholder={t("Device default")}
            emptyText={t("No voices installed")}
            options={voiceOptions}
            onChange={handlers.voice}
            searchable
            hint={t("Choose a voice from this computer or one installed on this device.")}
          />
        </View>
      ) : null}
      <IncomingCallSettingField botId={dot.id} />
      <BotSettingsGroupTitle>{t("Permissions")}</BotSettingsGroupTitle>
      <SettingsDisclosureRow
        title={t("Capabilities")}
        description={capabilitiesDescription}
        initiallyOpen={revealGroup === "capabilities"}
        testID="song-settings-capabilities"
      >
        <SettingsGroupActivity>
          <View style={styles.section}>
            <BotsPolicyControls data={data} actions={actions} dot={dot} />
          </View>
        </SettingsGroupActivity>
      </SettingsDisclosureRow>
      <BotRunScheduleSetting
        dotId={dot.id}
        serverId={
          dot.modelBinding?.serverId ??
          dot.profileBinding?.serverId ??
          dot.computerBinding?.serverId ??
          ""
        }
      />
      {connectedSections ? (
        <View
          ref={tasksRef}
          collapsable={false}
          style={styles.section}
          testID="song-settings-tasks-group"
        >
          <BotSettingsGroupTitle>{t("Chats")}</BotSettingsGroupTitle>
          {connectedSections}
        </View>
      ) : null}
      {!bar && computerRow}
    </View>
  );
  if (placement === "embedded") return content;
  if (placement === "bar")
    return (
      <SettingsSidebarShell
        title={t("Bot settings")}
        closeLabel={t("Close bot settings")}
        testID="song-bot-settings-pane"
        closeTestID="song-bot-settings-close"
        close={close}
        footer={footer}
        scrollRef={scrollRef}
      >
        {content}
      </SettingsSidebarShell>
    );
  return (
    <AdaptiveModalSheet
      visible={visible}
      onClose={close}
      header={header}
      footer={footer}
      scrollable={!ownsSheetScroll}
    >
      {ownsSheetScroll ? (
        <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled">
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </AdaptiveModalSheet>
  );
}

/** OpenDots' identity-led new-conversation layout; configuration lives in its dialog. */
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
  const [, setCreateSession] = useState(0);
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
            <Button onPress={newBot}>{t("musicBots.newBot", { defaultValue: "New bot" })}</Button>
          </View>
        </View>
        <CreateBotSheet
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
    <View key={dot.id} style={styles.conversationLanding} testID="song-conversation-landing">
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

/**
 * A ticked Space that has no computer yet. The Bot's chats can only reach pages of Spaces linked
 * to the computer the Bot runs on, so the notice carries the link itself instead of sending the
 * person to Space settings: one press links this Space to that computer. The button states the
 * destination, and linking still sends only the Space name and description.
 */
function SpaceLinkRow({
  spaceId,
  serverId,
  linkSpace,
}: {
  spaceId: string;
  serverId: string | null;
  linkSpace?: (spaceId: string, serverId: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const styles = useChordsStyles();
  const [state, setState] = useState<"idle" | "linking" | "failed">("idle");
  const handleLink = useCallback(async () => {
    if (!linkSpace || !serverId) return;
    setState("linking");
    try {
      await linkSpace(spaceId, serverId);
      setState("idle");
    } catch {
      setState("failed");
    }
  }, [linkSpace, serverId, spaceId]);
  return (
    <View style={styles.section}>
      <Text style={styles.muted}>
        {t("botsActions.spaceNotLinked", { code: "SONG_PAGES_SPACE_NOT_LINKED" })}
      </Text>
      {linkSpace && serverId ? (
        <View style={styles.between}>
          <Button
            loading={state === "linking"}
            onPress={handleLink}
            size="sm"
            testID={`link-space-${spaceId}`}
            variant="outline"
          >
            {t("Link Space")}
          </Button>
        </View>
      ) : null}
      {state === "failed" ? (
        <Text style={styles.muted}>
          {t(
            "Could not link this Space. Check the computer connection and retry. DOTS_HOST_LINK_FAILED",
          )}
        </Text>
      ) : null}
    </View>
  );
}
