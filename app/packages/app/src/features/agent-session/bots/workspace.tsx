import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ScrollView, Text, View, useWindowDimensions } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { ArrowLeft, Menu, PanelLeft, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { useBotScopeView, type BotScope } from "./use-bot-scope";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { RetainedPanel, RetainedPanelActivity } from "@/components/retained-panel";
import { BotsOverview } from "./bots-overview";
import { moveBotsProject } from "./project-headings/model";
import { dotsRepository } from "./device-store";
import { BotsHostLinks, BotsHostSync } from "./host-sync";
import { ProjectBoard } from "./project-board";
import {
  ProjectSettingsToggle,
  ProjectSidebar,
  BotsProjectRoom,
  roomHasCoordinatorConversation,
  shownOverviewDestination,
} from "./project-room";
import { useBotSettingsPane } from "./use-bot-settings-pane";
import { BotSettingsSwipeSurface } from "./settings-swipe";
import { MascotChoiceProvider } from "./mascot-choice";
import { NotificationAvatarCopies } from "./notification-avatar-copies";
import { MascotStatusProvider } from "./mascot-status";
import {
  LookPreferenceProvider,
  PetLibraryHosts,
  useHostLookPreference,
} from "@/features/agent-session/bots/pets";
import {
  HostBotLookProvider,
  useBotLookStore,
} from "@/features/agent-session/bots/pets/look-store";
import { resolveBotsSurfaceServerId } from "./computer";
import { useHosts } from "@/runtime/host-runtime";
import { BotPetHost } from "./bot-pet-host";
import { BotsDotPersona } from "./persona/index";
import { useIsCompactFormFactor } from "@/constants/layout";
import { PetCommandCenter } from "@/features/agent-session/bots/pets";
import { selectProjectCoordinator } from "./project-room/coordinator";
import { coordinatedProject, projectCoordinatorId } from "./project-board/model";
import { removeChatLinks } from "./composer-draft";
import type { DotsSnapshot } from "./repository";
import {
  Specialists,
  DotSettings,
  type BotSettingsTools,
  type DotsWorkspaceActions,
} from "./dot-home";
import { CreateBotSheet, type CreateBotValues } from "./create-bot";
import { rememberBotRunSchedule } from "./run-schedule";
import { SpaceLibrary, SpaceSettings, PageDocument } from "./space-workspace";
import { BOTS_BOARD_MIN_WIDTH, DotsNavigation, type BotsNavigationTools } from "./navigation";
import { BotMentionProvider, useBotMentionRouter } from "./mentions";
import { useBotRosterActions } from "./roster-menu";
import {
  addDot,
  addPage,
  addBotsProject,
  addSpace,
  assignProjectBot,
  restoreDot,
  setMessageOrder,
} from "./actions";
import { currentSavedBotsChat } from "./chat-search";
import type { SpecialistSettingsGroup } from "./dot-home";
import { useChordsStyles } from "./styles";
import type { Dot, DotChat, DotsData, BotsProject } from "./model";
import { BotsPageSyncStatus } from "./page-sync-status";
import type { BotsScopedFooterActions } from "./footer-scope";
import { BotsUtilityPage, type BotsUtilityKind, type BotsUtilityPageProps } from "./utility-pages";

const noMemories = () => undefined;

/** Fits the 56px mobile header with room above and below. */
const HEADER_MASCOT_SIZE = 40;

function botsNavigationIsActive(state: {
  active: boolean;
  editing: boolean;
  settings: boolean;
  compact: boolean;
  open: boolean;
  hidden: boolean;
}) {
  return (
    state.active &&
    !state.editing &&
    !state.settings &&
    (state.compact ? state.open : !state.hidden && !state.open)
  );
}

function workspaceSaveLabel(status: DotsSnapshot["status"]): string {
  if (status === "saved") return "All changes saved";
  if (status === "saving") return "Saving…";
  if (status === "loading") return "Loading…";
  return "Changes need attention";
}
function workspaceSaveNotice(status: DotsSnapshot["status"], ready: boolean): string {
  if (status === "conflict")
    return "Bots changed in another window. Your edits are still here. Copy a backup before loading the saved version.";
  if (ready) return "Could not save Bots. Your edits are still here. Retry or copy a backup.";
  return "Could not load saved Bots. Existing data has been kept. Retry to load it.";
}
function useCloseDrawerOnEscape(enabled: boolean, close: () => void) {
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [enabled, close]);
}

function BotsNavigationToggle({
  drawerMode,
  compact,
  state,
  onPress,
}: {
  drawerMode: boolean;
  compact: boolean;
  state: { expanded: boolean };
  onPress(): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  return (
    <Button
      size="sm"
      variant="ghost"
      leftIcon={compact ? Menu : PanelLeft}
      style={drawerMode ? undefined : styles.menuControl}
      accessibilityLabel={t("Toggle Bots navigation")}
      accessibilityState={state}
      onPress={onPress}
    >
      {drawerMode ? t("Bots") : undefined}
    </Button>
  );
}

function BotsNavigationArea({
  compact,
  hidden,
  drawer,
  onClose,
  children,
}: {
  compact: boolean;
  hidden: boolean;
  drawer: boolean;
  onClose(): void;
  children: ReactNode;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  if (compact) return null;
  // The desktop sidebar is always rendered; only the prototype drawer can be dismissed.
  if (!drawer) return <View style={styles.navigationScroll}>{children}</View>;
  if (hidden) return null;
  return (
    <>
      <Pressable
        style={styles.navigationScrim}
        accessibilityLabel={t("Close Bots navigation")}
        onPress={onClose}
      />
      <View style={styles.navigationDrawer}>
        <View style={styles.drawerHeader}>
          <Text style={styles.drawerTitle}>{t("Bots")}</Text>
          <Button
            accessibilityLabel={t("Close Bots navigation")}
            leftIcon={X}
            size="sm"
            variant="ghost"
            onPress={onClose}
          />
        </View>
        {children}
      </View>
    </>
  );
}

export interface BotsHeaderContent {
  navigation: ReactNode;
  breadcrumb: ReactNode;
  status: ReactNode;
}
export interface BotsConversationControls {
  active: boolean;
  editDot(id: string, group?: SpecialistSettingsGroup): void;
  selectSpace(id: string): void;
  /** Opens one of the bot's saved chats, revalidating its link first. */
  openChat(chat: DotChat): void;
  /** The one control that opens the bot's settings sidebar; absent when no bot is open. */
  botSettings?: { open: boolean; toggle(): void };
}

function WorkspaceSaveStatus({
  status,
  compact,
}: {
  status: DotsSnapshot["status"];
  compact: boolean;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  return (
    <Text
      accessibilityLiveRegion="polite"
      accessibilityLabel={t(workspaceSaveLabel(status))}
      style={styles.muted}
    >
      {t(compact && status === "saved" ? "Saved" : workspaceSaveLabel(status))}
    </Text>
  );
}

function useBotsOverview({
  restoring,
  conversationKey,
  conversation,
  tab,
  roomHasConversation,
  closeNavigation,
}: {
  restoring: boolean;
  conversationKey: string | null;
  conversation: ReactNode;
  tab: DotsData["tab"];
  /** The project room's Coordinator has a conversation open; it shows instead of the room composer. */
  roomHasConversation: boolean;
  closeNavigation(): void;
}) {
  const [overview, setOverview] = useState<{
    destination: "bots" | "projects" | "room" | null;
    conversationKey: string | null;
    explicit: boolean;
  }>(() => ({
    destination: restoring || conversationKey || conversation ? null : "bots",
    conversationKey,
    explicit: false,
  }));
  const destination = shownOverviewDestination({
    restoring,
    saved: overview,
    conversationKey,
    tab,
    roomHasConversation,
  });
  const [workMounted, setWorkMounted] = useState(
    Boolean(restoring || conversationKey || conversation || tab === "spaces"),
  );
  const showBots = useCallback(() => {
    if (!destination) setWorkMounted(true);
    setOverview({ destination: "bots", conversationKey, explicit: true });
    closeNavigation();
  }, [conversationKey, destination, closeNavigation]);
  const showProjects = useCallback(() => {
    if (!destination) setWorkMounted(true);
    setOverview({ destination: "projects", conversationKey, explicit: true });
    closeNavigation();
  }, [conversationKey, destination, closeNavigation]);
  const showRoom = useCallback(() => {
    if (!destination) setWorkMounted(true);
    setOverview({ destination: "room", conversationKey, explicit: true });
    closeNavigation();
  }, [conversationKey, destination, closeNavigation]);
  const showWork = useCallback(() => {
    setWorkMounted(true);
    setOverview({ destination: null, conversationKey, explicit: true });
  }, [conversationKey]);
  return { destination, workMounted, showBots, showProjects, showRoom, showWork };
}

function editingItem<T extends { id: string }>(
  items: T[],
  editing: { kind: "dot" | "space"; id: string } | null,
  kind: "dot" | "space",
) {
  return editing?.kind === kind ? items.find((entry) => entry.id === editing.id) : undefined;
}

function isCompactNavigationOpen(compact: boolean, navOpen: boolean): boolean {
  return compact && navOpen;
}

/** From this window width the bot settings are a bar beside the chat, never a sheet. */
const BOT_SETTINGS_BAR_MIN_WIDTH = 900;

export function DotsWorkspace({
  snapshot,
  actions,
  retry,
  copyBackup,
  reloadSaved,
  renderHeader,
  conversation,
  renderConversation,
  restoring = false,
  conversationKey = null,
  active = true,
  navigationDrawer = false,
  footerActions,
  settingsRequest,
  onSettingsRequestApplied,
  pages,
  pagesOpen = false,
  pagesBeside = false,
}: {
  navigationDrawer?: boolean; // PROTOTYPE (phase A screenshots only)
  snapshot: DotsSnapshot;
  actions: DotsWorkspaceActions;
  /** Dot-scoped panel owners for the footer; absent callers keep the Chords-global actions. */
  footerActions?: BotsScopedFooterActions;
  /**
   * A request from outside the workspace to open a Bot's settings at one group (for example the
   * Computer pane's "Open Bot computer settings"). It is applied once that Bot is the open one.
   */
  settingsRequest?: { key: string; dotId: string; group: SpecialistSettingsGroup } | null;
  onSettingsRequestApplied?(key: string): void;
  /** Retained bot panels (computer, connections, workflows, memories) shown as a page, not a sheet. */
  pages?: ReactNode;
  pagesOpen?: boolean;
  /** Show the pages beside the main area instead of replacing it (wide screens). */
  pagesBeside?: boolean;
  retry(): void;
  copyBackup(): void;
  reloadSaved(): void;
  renderHeader?(content: BotsHeaderContent): ReactNode;
  conversation?: ReactNode;
  renderConversation?(controls: BotsConversationControls): ReactNode;
  /** A saved conversation is opening; show a neutral state instead of the empty-start intro. */
  restoring?: boolean;
  /** Canonical conversation identity: external selections take precedence over the overview. */
  conversationKey?: string | null;
  active?: boolean;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  // The computer's look (ADR-0175, rewritten 2026-11-25) behind the `LookPreference` seam. The
  // open Space or Bot names the computer; the overview keeps the last one shown.
  const lookPreferenceHost = useMemo(
    () => resolveBotsSurfaceServerId(snapshot.data),
    [snapshot.data],
  );
  const rememberedLookHost = useBotLookStore((state) => state.lastHost);
  const hosts = useHosts();
  const keptLookHost =
    rememberedLookHost && hosts.some((entry) => entry.serverId === rememberedLookHost)
      ? rememberedLookHost
      : (hosts[0]?.serverId ?? null);
  // The overview has no Bot or Space to name a computer; the last computer shown, else the first
  // saved one, keeps the look and receives the chooser's write. This grants no access.
  const lookHost = lookPreferenceHost ?? keptLookHost;
  const lookPreference = useHostLookPreference(lookHost);
  const { width } = useWindowDimensions();
  const compact = width < BOTS_BOARD_MIN_WIDTH;
  const [navOpen, setNavOpen] = useState(false);
  const closeNavigation = useCallback(() => setNavOpen(false), []);
  // The sheet only exists in compact layouts. Widening the window while it is open would
  // otherwise leave navOpen set with nothing visible, and the page content stays inactive.
  useEffect(() => {
    if (!compact) setNavOpen(false);
  }, [compact]);
  const overview = useBotsOverview({
    restoring,
    conversationKey,
    conversation,
    tab: snapshot.data.tab,
    roomHasConversation: roomHasCoordinatorConversation(snapshot.data, conversationKey),
    closeNavigation,
  });
  const { destination, workMounted } = overview;
  // Scheduled & activity, Memories & research and settings are popups over the work. Any
  // navigation to work, a project or the bots list closes them.
  const [utility, setUtility] = useState<BotsUtilityKind | null>(null);
  const leaveUtility = useCallback(() => setUtility(null), []);
  const showBots = useCallback(() => {
    setUtility(null);
    overview.showBots();
  }, [overview]);
  const showProjects = useCallback(() => {
    setUtility(null);
    overview.showProjects();
  }, [overview]);
  const showRoom = useCallback(() => {
    setUtility(null);
    overview.showRoom();
  }, [overview]);
  const showWork = useCallback(() => {
    setUtility(null);
    overview.showWork();
  }, [overview]);
  const [botScope, setBotScope] = useState<BotScope | null>(null);
  const projectPaneFits = width >= 1200;
  const [projectPaneOpen, setProjectPaneOpen] = useState(projectPaneFits);
  // Below this width the project sidebar opens as a sheet, so a narrower window must not leave one open.
  useEffect(() => {
    if (!projectPaneFits) setProjectPaneOpen(false);
  }, [projectPaneFits]);
  const closeProjectPane = useCallback(() => setProjectPaneOpen(false), []);
  const toggleProjectPane = useCallback(() => setProjectPaneOpen((open) => !open), []);
  const [pendingProjectSettings, setPendingProjectSettings] = useState<string | null>(null);
  const clearPendingProjectSettings = useCallback(() => setPendingProjectSettings(null), []);
  const mainMenuPending = useRef(false);
  const [navHidden, setNavHidden] = useState(navigationDrawer);
  const drawerMode = navigationDrawer && !compact;
  const closeDrawer = useCallback(() => setNavHidden(true), []);
  useCloseDrawerOnEscape(navigationDrawer && !navHidden, closeDrawer);
  const [editing, setEditing] = useState<{
    kind: "dot" | "space";
    id: string;
    group?: SpecialistSettingsGroup;
  } | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const [creatingBot, setCreatingBot] = useState(false);
  const [createSession, setCreateSession] = useState(0);
  const openCreateBot = useCallback(() => {
    setNavOpen(false);
    setCreateSession((session) => session + 1);
    setCreatingBot(true);
  }, []);
  const closeCreateBot = useCallback(() => setCreatingBot(false), []);
  const { data, status, ready } = snapshot;
  const setBotMascot = useCallback(
    (dotId: string, mascot: string | undefined) => {
      actions.change((current) => ({
        ...current,
        dots: current.dots.map((item) => (item.id === dotId ? { ...item, mascot } : item)),
      }));
    },
    [actions],
  );
  const selectDot = useCallback(
    (selectedDotId: string, projectId?: string) => {
      showWork();
      setBotScope({ dotId: selectedDotId, projectId: projectId ?? null });
      actions.change((current) => ({
        ...current,
        tab: "dots",
        selectedDotId,
        selectedPageId: null,
      }));
      setNavOpen(false);
      if (actions.selectSpecialist) actions.selectSpecialist(selectedDotId);
      else {
        const chat = data.chats.toReversed().find((entry) => entry.dotId === selectedDotId);
        if (chat) actions.openChat?.(chat);
      }
    },
    [actions, data.chats, showWork],
  );
  const { mainMenu: openMainMenu } = actions;
  const editingDot = editingItem(data.dots, editing, "dot");
  const editingSpace = editingItem(data.spaces, editing, "space");
  const closeDotSettings = useCallback(() => {
    if (
      !editingDot ||
      editingRef.current?.kind !== "dot" ||
      editingRef.current.id !== editingDot.id
    )
      return;
    setEditing(null);
    actions.settingsDot?.(null);
  }, [actions, editingDot]);
  const requestMainMenu = useCallback(() => {
    mainMenuPending.current = true;
    setNavOpen(false);
  }, []);
  const mainMenuButton = useMemo(
    () =>
      compact && openMainMenu ? (
        <Button
          size="sm"
          variant="ghost"
          style={styles.navAction}
          leftIcon={ArrowLeft}
          onPress={requestMainMenu}
        >
          {t("Main menu")}
        </Button>
      ) : null,
    [compact, openMainMenu, requestMainMenu, t, styles],
  );
  const showBotPaneRef = useRef<((id: string, group?: SpecialistSettingsGroup) => boolean) | null>(
    null,
  );
  const handlers = useMemo(
    () => ({
      selectDot,
      selectSpace: (selectedSpaceId: string) => {
        showWork();
        actions.change((current) => ({
          ...current,
          tab: "spaces",
          selectedSpaceId,
          selectedPageId: null,
          query: "",
        }));
        setNavOpen(false);
      },
      selectPage: (selectedSpaceId: string, selectedPageId: string) => {
        showWork();
        actions.change((current) => ({
          ...current,
          tab: "spaces",
          selectedSpaceId,
          selectedPageId,
        }));
        setNavOpen(false);
      },
      openProjectRoom: (projectId: string) => {
        const project = (data.projects ?? []).find((entry) => entry.id === projectId);
        if (!project) return;
        setBotScope(null);
        actions.change((current) => ({
          ...selectProjectCoordinator(current, projectId),
          selectedProjectId: projectId,
          ...(project.spaceId ? { selectedSpaceId: project.spaceId } : {}),
        }));
        showRoom();
        // Like selecting any bot, bring back the Coordinator's latest conversation; without it a
        // running Coordinator opened as an empty new-chat composer.
        actions.selectSpecialist?.(projectCoordinatorId(projectId));
      },
      openProjectPage: (projectId: string, pageId: string) => {
        const project = (data.projects ?? []).find((entry) => entry.id === projectId);
        if (!project?.spaceId) return;
        const spaceId = project.spaceId;
        actions.change((current) => ({
          ...current,
          selectedProjectId: projectId,
          selectedSpaceId: spaceId,
          selectedPageId: pageId,
        }));
        showRoom();
      },
      newProjectPage: (projectId: string) => {
        const project = (data.projects ?? []).find((entry) => entry.id === projectId);
        if (!project?.spaceId) return;
        const spaceId = project.spaceId;
        const id = actions.createId();
        const created = actions.change((current) =>
          addPage(
            { ...current, selectedProjectId: projectId, selectedSpaceId: spaceId },
            id,
            spaceId,
            null,
            Date.now(),
          ),
        );
        if (created) showRoom();
      },
      newProject: async () => {
        const confirmed = await actions.confirm({
          title: t("Create project?"),
          message: t("This creates a new project with its own new Space."),
          confirmLabel: t("Create project"),
          destructive: false,
        });
        if (!confirmed) return;
        const id = actions.createId();
        const spaceId = actions.createId();
        if (!actions.change((current) => addBotsProject(current, id, spaceId))) return;
        setPendingProjectSettings(id);
        showProjects();
      },
      editProject: (projectId: string) => {
        setPendingProjectSettings(projectId);
        showProjects();
      },
      reorderMessages: (order: readonly string[]) => {
        actions.change((current) => setMessageOrder(current, order));
      },
      newDot: openCreateBot,
      newSpace: () => {
        showWork();
        setNavOpen(false);
        const id = actions.createId();
        if (actions.change((current) => addSpace(current, id))) setEditing({ kind: "space", id });
      },
      editDot: (id: string, group?: SpecialistSettingsGroup) => {
        setNavOpen(false);
        if (showBotPaneRef.current?.(id, group)) return;
        actions.settingsDot?.(id);
        setEditing({ kind: "dot", id, group });
      },
      editSpace: (id: string) => setEditing({ kind: "space", id }),
      openUtility: (kind: BotsUtilityKind) => {
        setNavOpen(false);
        setUtility(kind);
      },
      restoreBot: (dotId: string) => {
        actions.change((current) => restoreDot(current, dotId));
      },
      history: actions.history
        ? () => {
            setNavOpen(false);
            actions.history?.();
          }
        : undefined,
      openChat: (chat: DotChat) => {
        let target: DotChat | null = null;
        const changed = actions.change((current) => {
          target = currentSavedBotsChat(current, chat);
          return target
            ? { ...current, tab: "dots", selectedDotId: target.dotId, selectedPageId: null }
            : current;
        });
        if (!changed || !target) return;
        showWork();
        setBotScope((scope) => ({
          dotId: (target as DotChat).dotId,
          projectId: scope?.projectId ?? null,
        }));
        setNavOpen(false);
        actions.openChat?.(target);
      },
      closeEditing: () => {
        setEditing(null);
        actions.settingsDot?.(null);
      },
      openConnectionsFromSettings: actions.connections
        ? () => {
            actions.connections?.();
          }
        : undefined,
      clearChatLinks: async () => {
        if (
          await actions.confirm({
            title: t("Clear Bots chat links?"),
            message: t(
              "This removes all saved conversation links from Bots. Amble conversations and unsent composer drafts remain in History and their existing workspaces.",
            ),
            confirmLabel: t("Clear links"),
            destructive: true,
          })
        )
          actions.change((current) => removeChatLinks(current, () => true));
      },
    }),
    [actions, data.projects, t, showWork, showRoom, showProjects, selectDot, openCreateBot],
  );
  const createBot = useCallback(
    (initial: CreateBotValues) => {
      const id = actions.createId();
      if (!actions.change((current) => addDot(current, id, initial))) return;
      if (initial.runSchedule) void rememberBotRunSchedule(id, initial.runSchedule);
      setCreatingBot(false);
      actions.specialistCreated?.(id);
      selectDot(id);
    },
    [actions, selectDot],
  );
  const openBotInProject = useBotScopeView({ data, handlers });
  // The project whose pages sit beside the work: the open room, or the project a bot or its
  // Coordinator is working in.
  const pagesProject = useMemo(() => {
    const projects = data.projects ?? [];
    if (destination === "room")
      return projects.find((entry) => entry.id === data.selectedProjectId);
    if (destination) return undefined;
    const scoped = botScope?.projectId
      ? projects.find((entry) => entry.id === botScope.projectId)
      : undefined;
    if (scoped) return scoped;
    return data.tab === "dots" && data.selectedDotId
      ? (coordinatedProject(data, data.selectedDotId) ?? undefined)
      : undefined;
  }, [data, destination, botScope]);
  const botSheet = useMemo(
    () => ({
      isOpen: (id: string) => editingRef.current?.kind === "dot" && editingRef.current.id === id,
      open: handlers.editDot,
      close: closeDotSettings,
    }),
    [handlers, closeDotSettings],
  );
  const botPane = useBotSettingsPane({
    data,
    destination,
    fits: width >= BOT_SETTINGS_BAR_MIN_WIDTH,
    settingsDot: actions.settingsDot,
    sheet: botSheet,
    projectPaneOpen,
    closeProjectPane,
  });
  showBotPaneRef.current = botPane.show;
  useEffect(() => {
    // Wait until the requested Bot is the open one, so the bar (not the sheet) shows it.
    if (!active || !settingsRequest || botPane.dot?.id !== settingsRequest.dotId) return;
    handlers.editDot(settingsRequest.dotId, settingsRequest.group);
    onSettingsRequestApplied?.(settingsRequest.key);
  }, [active, settingsRequest, botPane.dot?.id, handlers, onSettingsRequestApplied]);
  const botToolsFor = useCallback(
    (dotId: string): BotSettingsTools => ({
      memories: footerActions?.memoriesFor ? () => footerActions.memoriesFor?.(dotId) : undefined,
      research: footerActions?.knowledgeFor ? () => footerActions.knowledgeFor?.(dotId) : undefined,
      schedules: footerActions?.schedulesFor
        ? () => footerActions.schedulesFor?.(dotId)
        : undefined,
      responsibilities: footerActions?.responsibilitiesFor
        ? () => footerActions.responsibilitiesFor?.(dotId)
        : undefined,
      renderComputer: footerActions?.renderComputerFor
        ? ({ close }) => footerActions.renderComputerFor?.({ dotId, data, close }) ?? null
        : undefined,
      renderConnected: footerActions?.renderConnectedFor
        ? ({ openSettings }) =>
            footerActions.renderConnectedFor?.({
              dotId,
              data,
              compact,
              openSettings,
              openChat: handlers.openChat,
            }) ?? null
        : undefined,
    }),
    [footerActions, data, compact, handlers.openChat],
  );
  // A Coordinator is a bot, so its chats list is the one a regular bot's settings show.
  const renderCoordinatorChats = useCallback(
    (project: BotsProject) =>
      botToolsFor(projectCoordinatorId(project.id)).renderConnected?.({
        openSettings: () => undefined,
      }) ?? null,
    [botToolsFor],
  );
  const botPaneTools = useMemo(
    () => botToolsFor(botPane.dot?.id ?? ""),
    [botToolsFor, botPane.dot?.id],
  );
  const editingTools = useMemo(
    () => botToolsFor(editingDot?.id ?? ""),
    [botToolsFor, editingDot?.id],
  );
  const toggleNavigation = useCallback(() => {
    mainMenuPending.current = false;
    if (compact) {
      // No sidebar sheet on a phone: the menu button returns to the Bots overview, and from the
      // overview itself it opens the app's main menu.
      if (destination === "bots" && !utility && openMainMenu) openMainMenu();
      else showBots();
    } else setNavHidden((hidden) => !hidden);
  }, [compact, destination, utility, openMainMenu, showBots]);
  const presentation = useMemo(
    () => ({
      editingVisible: active && Boolean(editingDot || editingSpace),
      contentActive: active && !utility && !editing && !isCompactNavigationOpen(compact, navOpen),
      editingHeader: { title: editingDot ? t("Specialist settings") : t("Space settings") },
    }),
    [t, editingDot, editingSpace, editing, utility, active, compact, navOpen],
  );
  const navigationTools = useMemo(
    () => ({
      schedules: () => handlers.openUtility("activity"),
      knowledge: () => handlers.openUtility("memories"),
      settings: () => handlers.openUtility("settings"),
    }),
    [handlers],
  );
  const mentionRouter = useBotMentionRouter({ data, actions, selectDot: handlers.selectDot });
  const rosterActions = useBotRosterActions({
    data,
    owners: actions,
    selectDot: handlers.selectDot,
    editDot: handlers.editDot,
  });
  const navigation = (
    <DotsNavigation
      roster={rosterActions}
      destination={destination}
      openProject={handlers.openProjectRoom}
      showOverview={showBots}
      newProject={handlers.newProject}
      newDot={handlers.newDot}
      active={botsNavigationIsActive({
        active,
        editing: Boolean(editing),
        settings: false,
        compact,
        open: navOpen,
        hidden: navHidden,
      })}
      data={data}
      tools={navigationTools}
      mainMenu={mainMenuButton}
      selectDot={handlers.selectDot}
      reorderMessages={handlers.reorderMessages}
      sharedSpecialists={actions.renderSharedSpecialists}
    />
  );
  const utilityProps = useMemo<BotsUtilityPageProps | null>(
    () =>
      utility
        ? {
            kind: utility,
            data,
            actions,
            active: active && !pagesOpen,
            back: leaveUtility,
            openBot: handlers.selectDot,
            restoreBot: handlers.restoreBot,
            openMemories: footerActions?.knowledgeFor ?? noMemories,
            openConnections: handlers.openConnectionsFromSettings,
            clearChatLinks: handlers.clearChatLinks,
            loadSchedules: actions.loadSchedules,
            loadMemories: actions.loadMemories,
            personFacts: actions.personFacts,
          }
        : null,
    [utility, data, actions, active, pagesOpen, leaveUtility, handlers, footerActions],
  );
  const navigationState = useMemo(
    () => ({ expanded: compact ? navOpen : true }),
    [compact, navOpen],
  );
  const roomProject =
    destination === "room"
      ? (data.projects ?? []).find((entry) => entry.id === data.selectedProjectId)
      : undefined;
  const header: BotsHeaderContent = useMemo(
    () => ({
      navigation:
        compact || drawerMode ? (
          <BotsNavigationToggle
            drawerMode={drawerMode}
            compact={compact}
            state={navigationState}
            onPress={toggleNavigation}
          />
        ) : null,
      breadcrumb: destination ? (
        <Text style={styles.breadcrumb} numberOfLines={1} testID="bot-current-title">
          {roomProject?.name.trim() || t(destination === "bots" ? "Bots" : "Projects")}
        </Text>
      ) : (
        <WorkspaceBreadcrumb data={data} />
      ),
      status: (
        <>
          {pagesProject && (
            <ProjectSettingsToggle open={projectPaneOpen} toggle={toggleProjectPane} />
          )}
          <WorkspaceSaveStatus status={status} compact={compact} />
        </>
      ),
    }),
    [
      styles,
      compact,
      drawerMode,
      navigationState,
      toggleNavigation,
      destination,
      roomProject?.name,
      t,
      data,
      pagesProject,
      projectPaneOpen,
      toggleProjectPane,
      status,
    ],
  );
  const conversationContent = useMemo(
    () =>
      renderConversation
        ? renderConversation({
            ...handlers,
            active: presentation.contentActive && !destination,
            botSettings: botPane.dot ? { open: botPane.open, toggle: botPane.toggle } : undefined,
          })
        : conversation,
    [
      renderConversation,
      handlers,
      conversation,
      presentation.contentActive,
      destination,
      botPane.dot,
      botPane.open,
      botPane.toggle,
    ],
  );
  const content = (
    <MascotChoiceProvider dots={data.dots}>
      <MascotStatusProvider dots={data.dots} chats={data.chats}>
        <PetLibraryHosts />
        <NotificationAvatarCopies dots={data.dots} ready={ready} />
        <BotsHostLinks repository={dotsRepository} />
        <BotPetHost
          dots={data.dots}
          selectedDotId={data.tab === "dots" ? data.selectedDotId : null}
        />
        <PetCommandCenter
          dot={
            data.tab === "dots"
              ? data.dots.find((entry) => entry.id === data.selectedDotId)
              : undefined
          }
          setMascot={setBotMascot}
        />
        <BotSettingsSwipeSurface
          enabled={compact && presentation.contentActive && !creatingBot && Boolean(botPane.dot)}
          onOpen={botPane.toggle}
        >
          <View style={styles.root}>
            {renderHeader ? (
              renderHeader(header)
            ) : (
              <View style={styles.topbar}>
                {header.navigation}
                {header.breadcrumb}
                {header.status}
              </View>
            )}
            <WorkspaceSaveRecovery
              snapshot={snapshot}
              retry={retry}
              copyBackup={copyBackup}
              reloadSaved={reloadSaved}
            />
            <WorkspaceBody
              ready={ready}
              destination={destination}
              workMounted={workMounted}
              conversationContent={conversationContent}
              active={presentation.contentActive}
              restoring={restoring}
              data={data}
              actions={actions}
              compact={width < 1200}
              selectDot={handlers.selectDot}
              newDot={handlers.newDot}
              editDot={handlers.editDot}
              editSpace={handlers.editSpace}
              newSpace={handlers.newSpace}
              selectSpace={handlers.selectSpace}
              openProject={handlers.selectSpace}
              openProjectRoom={handlers.openProjectRoom}
              editProject={handlers.editProject}
              openBotInProject={openBotInProject}
              pagesProject={pagesProject}
              projectPaneOpen={projectPaneOpen}
              closeProjectPane={closeProjectPane}
              botPane={botPane.docked}
              botPaneGroup={botPane.group}
              botPaneGroupKey={botPane.groupKey}
              botPaneTools={botPaneTools}
              renderCoordinatorChats={renderCoordinatorChats}
              closeBotPane={botPane.close}
              openProjectPage={handlers.openProjectPage}
              newProjectPage={handlers.newProjectPage}
              pendingProjectSettings={pendingProjectSettings}
              clearPendingProjectSettings={clearPendingProjectSettings}
              pages={pages}
              pagesOpen={pagesOpen}
              pagesBeside={pagesBeside}
              utility={utilityProps}
              navigationTools={navigationTools}
            >
              <BotsNavigationArea
                compact={compact}
                hidden={navHidden}
                drawer={navigationDrawer}
                onClose={closeDrawer}
              >
                {navigation}
              </BotsNavigationArea>
            </WorkspaceBody>
            <CreateBotSheet
              key={createSession}
              visible={active && creatingBot}
              onClose={closeCreateBot}
              create={createBot}
              hosts={actions.hosts}
              spaces={data.spaces}
              defaultPolicy={data.policy}
            />
            {editingDot && (
              <DotSettings
                key={editingDot.id}
                dot={editingDot}
                data={data}
                actions={actions}
                close={closeDotSettings}
                visible={presentation.editingVisible}
                initialGroup={editing?.group}
                tools={editingTools}
              />
            )}
            <AdaptiveModalSheet
              visible={presentation.editingVisible && !!editingSpace}
              onClose={handlers.closeEditing}
              header={presentation.editingHeader}
            >
              {editingSpace && (
                <SpaceSettings
                  key={editingSpace.id}
                  space={editingSpace}
                  data={data}
                  actions={actions}
                  close={handlers.closeEditing}
                />
              )}
            </AdaptiveModalSheet>
          </View>
        </BotSettingsSwipeSurface>
      </MascotStatusProvider>
    </MascotChoiceProvider>
  );
  return (
    <BotLookFrame
      look={{ host: lookHost, active }}
      preference={{ preference: lookPreference }}
      mention={{ router: mentionRouter }}
    >
      {content}
    </BotLookFrame>
  );
}

function BotLookFrame({
  look,
  preference,
  mention,
  children,
}: {
  look: Omit<ComponentProps<typeof HostBotLookProvider>, "children">;
  preference: Omit<ComponentProps<typeof LookPreferenceProvider>, "children">;
  mention: Omit<ComponentProps<typeof BotMentionProvider>, "children">;
  children: ReactNode;
}) {
  return (
    <HostBotLookProvider {...look}>
      <LookPreferenceProvider {...preference}>
        <BotMentionProvider {...mention}>{children}</BotMentionProvider>
      </LookPreferenceProvider>
    </HostBotLookProvider>
  );
}

function WorkspaceBody({
  ready,
  destination,
  workMounted,
  conversationContent,
  children,
  active,
  restoring,
  data,
  actions,
  compact,
  selectDot,
  newDot,
  editDot,
  editSpace,
  newSpace,
  selectSpace,
  openProject,
  openProjectRoom,
  editProject,
  openBotInProject,
  pagesProject,
  projectPaneOpen,
  closeProjectPane,
  botPane,
  botPaneGroup,
  botPaneGroupKey,
  botPaneTools,
  renderCoordinatorChats,
  closeBotPane,
  openProjectPage,
  newProjectPage,
  pendingProjectSettings,
  clearPendingProjectSettings,
  pages,
  pagesOpen,
  pagesBeside,
  utility,
  navigationTools,
}: ComponentProps<typeof WorkspaceMain> &
  Pick<ComponentProps<typeof BotsOverview>, "selectDot" | "newDot"> & {
    ready: boolean;
    destination: "bots" | "projects" | "room" | null;
    workMounted: boolean;
    conversationContent: ReactNode;
    children: ReactNode;
    selectSpace(id: string): void;
    openProject(id: string): void;
    openProjectRoom(id: string): void;
    editProject(id: string): void;
    openBotInProject(id: string): void;
    pagesProject: BotsProject | undefined;
    projectPaneOpen: boolean;
    closeProjectPane(): void;
    botPane: Dot | undefined;
    botPaneGroup: SpecialistSettingsGroup | undefined;
    botPaneGroupKey: number;
    botPaneTools: ComponentProps<typeof DotSettings>["tools"];
    renderCoordinatorChats(project: BotsProject): ReactNode;
    closeBotPane(): void;
    openProjectPage(projectId: string, pageId: string): void;
    newProjectPage(projectId: string): void;
    pendingProjectSettings: string | null;
    clearPendingProjectSettings(): void;
    pages: ReactNode;
    pagesOpen: boolean;
    pagesBeside: boolean;
    utility: BotsUtilityPageProps | null;
    navigationTools: BotsNavigationTools;
  }) {
  const styles = useChordsStyles();
  const assignProject = useCallback(
    (dotId: string, projectId: string, assigned: boolean) => {
      actions.change((current) => assignProjectBot(current, projectId, dotId, assigned));
    },
    [actions],
  );
  const moveProject = useCallback(
    (projectId: string, step: -1 | 1, shown: readonly string[]) => {
      actions.change((current) => moveBotsProject(current, projectId, step, shown));
    },
    [actions],
  );
  const mainOpen = !pagesOpen || pagesBeside;
  return (
    ready && (
      <View style={styles.body}>
        {children}
        <RetainedPanel active={mainOpen} style={styles.bodyMain}>
          <RetainedPanelActivity active={active && mainOpen}>
            {destination === "bots" && (
              <ScrollView
                style={styles.main}
                contentContainerStyle={styles.mainContent}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.botsWithSync}>
                  <View style={styles.botsWithSyncMain}>
                    <BotsOverview
                      data={data}
                      selectDot={selectDot}
                      editDot={editDot}
                      viewWorkspace={actions.viewWorkspace}
                      assignProject={assignProject}
                      newDot={newDot}
                      selectedDotId={data.selectedDotId}
                      openProject={openProjectRoom}
                      moveProject={moveProject}
                      editProject={editProject}
                      tools={navigationTools}
                    />
                  </View>
                  <BotsHostSync />
                </View>
              </ScrollView>
            )}
            {destination === "projects" && (
              <ProjectBoard
                data={data}
                actions={actions}
                active={active}
                selectDot={selectDot}
                editDot={editDot}
                selectSpace={selectSpace}
                openProject={openProject}
                openProjectRoom={openProjectRoom}
                settingsRequest={pendingProjectSettings}
                settingsRequestHandled={clearPendingProjectSettings}
              />
            )}
            {destination === "room" && (
              <ProjectRoomDestination
                data={data}
                actions={actions}
                active={active}
                compact={compact}
                openBot={openBotInProject}
                editDot={editDot}
                editSpace={editSpace}
                newSpace={newSpace}
              />
            )}
            {(workMounted || !destination) && (
              <RetainedPanel active={!destination}>
                {conversationContent ? (
                  <RetainedPanelActivity active={active && !destination}>
                    <View style={styles.conversation}>{conversationContent}</View>
                  </RetainedPanelActivity>
                ) : (
                  <WorkspaceMain
                    restoring={restoring}
                    active={active && !destination}
                    data={data}
                    actions={actions}
                    compact={compact}
                    editDot={editDot}
                    editSpace={editSpace}
                    newSpace={newSpace}
                  />
                )}
              </RetainedPanel>
            )}
            {pagesProject && (
              <ProjectSidePane
                data={data}
                project={pagesProject}
                compact={compact}
                open={projectPaneOpen}
                close={closeProjectPane}
                board={{
                  actions,
                  active,
                  selectDot,
                  editDot,
                  selectSpace,
                  openProject,
                  openProjectRoom,
                }}
                openPage={openProjectPage}
                newPage={newProjectPage}
                openBot={openBotInProject}
                renderChats={renderCoordinatorChats}
              />
            )}
            {botPane && (
              <View style={styles.pagesPane}>
                <DotSettings
                  key={botPane.id}
                  dot={botPane}
                  data={data}
                  actions={actions}
                  close={closeBotPane}
                  initialGroup={botPaneGroup}
                  initialGroupKey={botPaneGroupKey}
                  tools={botPaneTools}
                  placement="bar"
                />
              </View>
            )}
          </RetainedPanelActivity>
        </RetainedPanel>
        {utility && <BotsUtilityPage {...utility} />}
        <RetainedPanel active={pagesOpen} style={pagesBeside ? styles.pagesBeside : undefined}>
          {pages}
        </RetainedPanel>
      </View>
    )
  );
}

function ProjectSidePane({
  data,
  project,
  compact,
  open,
  close,
  board,
  openPage,
  newPage,
  openBot,
  renderChats,
}: {
  data: DotsData;
  project: BotsProject;
  renderChats?(project: BotsProject): ReactNode;
  compact: boolean;
  open: boolean;
  close(): void;
  board: ComponentProps<typeof ProjectSidebar>["board"];
  openPage(projectId: string, pageId: string): void;
  newPage(projectId: string): void;
  openBot(dotId: string): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const sheetHeader = useMemo(() => ({ title: t("Project settings") }), [t]);
  const selectPage = useCallback(
    (pageId: string) => openPage(project.id, pageId),
    [openPage, project.id],
  );
  const create = useCallback(() => newPage(project.id), [newPage, project.id]);
  const sidebar = (
    <ProjectSidebar
      data={data}
      project={project}
      board={board}
      openPage={selectPage}
      newPage={create}
      openBot={openBot}
      chats={renderChats?.(project)}
      close={close}
    />
  );
  if (compact)
    return (
      <AdaptiveModalSheet visible={open} onClose={close} header={sheetHeader}>
        {sidebar}
      </AdaptiveModalSheet>
    );
  return open ? <View style={styles.pagesPane}>{sidebar}</View> : null;
}

function ProjectRoomDestination({
  data,
  openBot,
  ...content
}: Omit<ComponentProps<typeof WorkspaceContent>, "compact"> & {
  compact: boolean;
  openBot(dotId: string): void;
}) {
  const styles = useChordsStyles();
  const project = (data.projects ?? []).find((entry) => entry.id === data.selectedProjectId);
  if (!project) return null;
  return (
    <ScrollView
      style={styles.main}
      contentContainerStyle={styles.mainContent}
      keyboardShouldPersistTaps="handled"
    >
      <BotsProjectRoom data={data} project={project} openBot={openBot}>
        <ProjectRoomMain data={data} project={project} {...content} />
      </BotsProjectRoom>
    </ScrollView>
  );
}

/**
 * The room's main area is the project's Coordinator, where a task is split across the bots. An
 * opened page replaces it until the page's Back returns here.
 */
function ProjectRoomMain({
  data,
  project,
  ...content
}: { project: BotsProject } & ComponentProps<typeof WorkspaceContent>) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const { spaceId } = project;
  const pageOpen =
    !!spaceId &&
    data.pages.some((entry) => entry.id === data.selectedPageId && entry.spaceId === spaceId);
  // WorkspaceContent shows a page only for the Space view, so present the room's Space as selected.
  const spaceData = useMemo(
    () => ({ ...data, tab: "spaces" as const, selectedSpaceId: spaceId }),
    [data, spaceId],
  );
  if (pageOpen) return <WorkspaceContent data={spaceData} {...content} />;
  if (data.tab === "dots" && data.selectedDotId && coordinatedProject(data, data.selectedDotId))
    return <Specialists data={data} actions={content.actions} edit={content.editDot} />;
  if (project.spaceId) return <WorkspaceContent data={data} {...content} />;
  return (
    <Text style={styles.muted}>{t("Choose a Space for this project in Project settings.")}</Text>
  );
}

function WorkspaceMain({
  restoring,
  ...content
}: { restoring: boolean } & ComponentProps<typeof WorkspaceContent>) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  if (restoring)
    return (
      <View
        style={styles.main}
        testID="bot-restoring"
        accessibilityRole="progressbar"
        accessibilityLabel={t("Opening conversation…")}
      >
        <Text accessibilityLiveRegion="polite" style={[styles.muted, styles.restoring]}>
          {t("Opening conversation…")}
        </Text>
      </View>
    );
  return (
    <ScrollView
      style={styles.main}
      contentContainerStyle={styles.mainContent}
      keyboardShouldPersistTaps="handled"
    >
      <WorkspaceContent {...content} />
    </ScrollView>
  );
}

function WorkspaceContent({
  active,
  data,
  actions,
  compact,
  editDot,
  editSpace,
  newSpace,
}: {
  active: boolean;
  data: DotsData;
  actions: DotsWorkspaceActions;
  compact: boolean;
  editDot(id: string, group?: SpecialistSettingsGroup): void;
  editSpace(id: string): void;
  newSpace(): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const space = data.spaces.find((entry) => entry.id === data.selectedSpaceId);
  const page = data.pages.find(
    (entry) => entry.id === data.selectedPageId && entry.spaceId === space?.id,
  );
  const syncTarget = useMemo(
    () =>
      space?.hostBinding
        ? {
            spaceId: space.id,
            serverId: space.hostBinding.serverId,
            hostSpaceId: space.hostBinding.spaceId ?? space.id,
          }
        : null,
    [space],
  );
  const settings = useCallback(() => {
    if (space) editSpace(space.id);
  }, [space, editSpace]);
  if (data.tab === "dots") return <Specialists data={data} actions={actions} edit={editDot} />;
  if (!space)
    return (
      <View style={styles.landing}>
        <Text style={styles.heroTitle}>{t("Your working documents, together.")}</Text>
        <Text style={styles.muted}>{t("Create a Space to start writing.")}</Text>
        <Button onPress={newSpace}>{t("Create Space")}</Button>
      </View>
    );
  return (
    <View style={styles.section}>
      <BotsPageSyncStatus active={active} actions={actions} target={syncTarget} />
      {page ? (
        <PageDocument
          key={page.id}
          page={page}
          data={data}
          actions={actions}
          compact={compact}
          active={active}
        />
      ) : (
        <SpaceLibrary
          key={space.id}
          space={space}
          data={data}
          actions={actions}
          settings={settings}
        />
      )}
    </View>
  );
}

function WorkspaceSaveRecovery({
  snapshot,
  retry,
  copyBackup,
  reloadSaved,
}: {
  snapshot: DotsSnapshot;
  retry(): void;
  copyBackup(): void;
  reloadSaved(): void;
}) {
  const styles = useChordsStyles();
  const { t } = useTranslation();
  const { status, ready, code } = snapshot;
  if (status !== "error" && status !== "conflict") return null;
  return (
    <View style={styles.notice}>
      <Text accessibilityRole="alert" style={styles.error}>
        {t(workspaceSaveNotice(status, ready))}
      </Text>
      <Text selectable style={styles.muted}>
        {code}
      </Text>
      <View style={styles.row}>
        {status !== "conflict" && (
          <Button size="sm" variant="outline" onPress={retry}>
            {t("Retry")}
          </Button>
        )}
        {ready && (
          <Button size="sm" variant="outline" onPress={copyBackup}>
            {t("Copy all Bots data")}
          </Button>
        )}
        {status === "conflict" && (
          <Button size="sm" variant="outline" onPress={reloadSaved}>
            {t("Load saved version")}
          </Button>
        )}
      </View>
    </View>
  );
}

function WorkspaceBreadcrumb({ data }: { data: DotsData }) {
  const styles = useChordsStyles();
  const mobile = useIsCompactFormFactor();
  const { t } = useTranslation();
  const dot = data.dots.find((entry) => entry.id === data.selectedDotId);
  const space = data.spaces.find((entry) => entry.id === data.selectedSpaceId);
  const page = data.pages.find(
    (entry) => entry.id === data.selectedPageId && entry.spaceId === space?.id,
  );
  const dotLabel = dot ? dot.name.trim() || t("Unnamed bot") : t("Specialists");
  const label =
    data.tab === "spaces"
      ? `${space?.name || t("Spaces")} / ${page?.title || t("Pages")}`
      : dotLabel;
  const title = (
    <Text style={styles.breadcrumb} numberOfLines={1} testID="bot-current-title">
      {label}
    </Text>
  );
  if (!mobile || !dot || data.tab === "spaces") return title;
  return (
    <View style={styles.breadcrumbWithBot}>
      <BotsDotPersona
        data={data}
        dot={dot}
        compact
        showStatus={false}
        mascotSize={HEADER_MASCOT_SIZE}
      />
      {title}
    </View>
  );
}
