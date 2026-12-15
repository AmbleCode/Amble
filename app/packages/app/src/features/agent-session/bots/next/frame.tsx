// The new Bots layout (`DESIGN.md` §2): on a wide window the Bot selector and the chat, with the
// right pane (the shown Bot's panel) beside them only while it has something to show; between 600 and
// 1099 points the selector and the chat; on a phone the tabs Bots, Chats and Needs you, with a Bot's
// chat pushed over them. The selector is v0.2.4's "Messages" list and icon foot (`selector.tsx`).
// Shared screens fill the other places through `screens.ts`; the chat body itself stays Amble's
// composer and agent panel. Beside the selector, Home (the message box, then Needs you) takes the
// chat's place while no Bot is open, and opens from the "Messages" heading or a notification's link;
// on a phone the message box leads the Bots tab and Needs you is its own tab. Without a right pane,
// the Bot panel takes the chat's place. New bot and New project open in a modal over what is shown.
import { ArrowLeft, Bell } from "lucide-react-native";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useBotsStrings } from "../kit/strings";
import { useQueryClient } from "@tanstack/react-query";
import { useWindowDimensions, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { WindowChromeRegion } from "@/utils/desktop-window";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import { EmptyState, Notice } from "../kit/components";
import { buttonGlyph } from "../kit/components/icon";
import {
  router,
  sharedNavigation,
  SharedScreen,
  useSharedNavigation,
  type SharedLocation,
  type SharedView,
} from "../kit/compat/expo-router";
import { NativeTabs } from "../kit/compat/expo-router/native-tabs";
import type { CreateBotHost } from "../create-bot";
import { dotsRepository } from "../device-store";
import { MascotChoiceProvider } from "../mascot-choice";
import { MascotStatusProvider } from "../mascot-status";
import { BotPetHost } from "../bot-pet-host";
import { PetCommandCenter } from "@/features/agent-session/bots/pets";
import { selectProjectCoordinator } from "../project-room/coordinator";
import { FrameRoom, RoomPane, useFrameRoom } from "./room";
import { readKindsAgain } from "../seams/live";
import { AnswerInChat, useNeedsYouCount, useSharedNeedsYou } from "./answer-in-chat";
import { BotSwitchKeys } from "./bot-switch-keys";
import { useLinkedChat, type LinkedChat } from "./linked-chat";
import { AmbleTools, type AmbleToolOpeners, type AmbleToolRequest } from "./amble-tools";
import { BotGroups } from "./bot-groups";
import { BotTilesProvider } from "./bot-tiles";
import { unseenRunNow } from "./use-bot-status";
import { resolveChatRoute, type ChatRoute } from "./chat-route";
import { ChatsPlace } from "./chats-place";
import { BotsHome, HomeMessage } from "./home";
import { botsColor } from "../kit/tokens";
import type { SpecialistSettingsGroup } from "../dot-home";
import type { Dot, DotChat, DotsData } from "../model";
import { BotSettingsSwipeSurface } from "../settings-swipe";
import { BotPanel } from "./bot-panel";
import type { FrameSettingsHost } from "./bot-settings-ports";
import { BotsChat, type BotsChatRequest } from "./chat";
import {
  FRAME_TABS,
  frameRoute,
  newChatIsOpen,
  routinesAreOpen,
  upkeepIsOpen,
  frameWidth,
  RIGHT_PANE_WIDTH,
  type FrameRoute,
  type FrameWidth,
} from "./frame-model";
import { NewBotModal, NewProjectModal, PROJECT_LIMIT } from "./create-modals";
import { BOT_LIMIT } from "./new-bot";
import { RoutinesPlace } from "./routines";
import { SHARED_SCREENS } from "./screens";
import { BotsSelector } from "./selector";
import { UpkeepPlace } from "./upkeep";
import type { UpkeepThing } from "./bot-panel-model";

const QuietSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: botsColor(theme, "muted-foreground"),
}));
const BACK = buttonGlyph(ArrowLeft);
const NO_HOSTS: readonly FrameSettingsHost[] = [];

export interface BotsFrameProps {
  data: DotsData;
  /** The host the shared screens read from, or null when none that keeps Bots is connected. */
  hostId: string | null;
  /**
   * The host's first list of agents has not arrived yet (after a reload, say): what waits on the
   * person and which Bots are working are not known, so nothing claims either until it does.
   */
  loading?: boolean;
  /** The Bots screen is in front of the person: its route is focused and the app is showing. */
  visible?: boolean;
  /** A Bot a link opened (`/dots?specialist=`); on a phone its chat is pushed over the tabs. */
  linkedBotId: string | null;
  /** A Space or page a link opened (`/dots?space=&page=`); it opens in the Spaces place. */
  linkedPage?: { spaceId: string; pageId?: string } | null;
  /** A chat a link names (`&conversation=`), shown with the Bot's computer when `panel` says so. */
  linkedChat?: LinkedChat | null;
  /** The computers New Bot can put a Bot on. */
  hosts?: readonly CreateBotHost[];
  /** Turns the preview off on this device and shows the current layout. */
  /** Shows the current layout for this app session, opening `botId` there. */
  openInCurrent(botId?: string): void;
  /** Opens Bots settings (the computer's Bots page in Settings). */
  showBotsSettings?(): void;
}

const NO_PARAMS: Readonly<Record<string, string>> = {};

/** One shared screen in its place, or the place's own empty state (`children`) while it has none. */
function Place({
  view,
  params = NO_PARAMS,
  children,
}: {
  view: SharedView;
  /** What the screen was opened with, such as the request a notification is about. */
  params?: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const Screen = SHARED_SCREENS[view];
  const location = useMemo<SharedLocation>(() => ({ view, params }), [view, params]);
  if (!Screen) return children;
  return (
    <SharedScreen location={location}>
      <Screen />
    </SharedScreen>
  );
}

function NotInPreview({
  title,
  openInCurrent,
  testID,
}: {
  title: string;
  openInCurrent(): void;
  testID: string;
}) {
  const { t } = useBotsStrings();
  const action = useMemo(
    () => (
      <Button variant="ghost" onPress={openInCurrent}>
        {t("Open the current layout")}
      </Button>
    ),
    [openInCurrent, t],
  );
  return (
    <EmptyState
      title={title}
      description={t("This part is not in the new layout yet.")}
      testID={testID}
      action={action}
    />
  );
}

interface ColumnProps {
  data: DotsData;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading: boolean;
  /** The device holds as many Bots as it can (64). */
  atLimit: boolean;
  /** The Bot whose chat is shown. */
  selectedDotId: string | null;
  openInCurrent(): void;
  notify(message: string): void;
  openRoom(projectId: string): void;
  newBot(): void;
  newProject(): void;
  /** Opens Home beside the selector; on a phone the Bots tab is Home. */
  openHome?: () => void;
  /** Opens the Chats list beside the selector; on a phone Chats is a tab. */
  openChats?: () => void;
  /** Home's message box, which leads the Bots tab on a phone. */
  message?: ReactNode;
  /** What Amble's tools need; absent where Bots settings cannot open. */
  tools?: Omit<ComponentProps<typeof AmbleTools>, "trigger">;
}

/** The Bot selector, its foot opening Amble's own tools. */
function BotsColumn({
  full,
  openHome,
  openChats,
  tools,
  openInCurrent: _openInCurrent,
  ...rest
}: ColumnProps & {
  /** On a phone the selector is the whole Bots tab. */
  full: boolean;
}) {
  const selector = (open?: AmbleToolOpeners) => (
    <BotsSelector
      {...rest}
      full={full}
      openHome={full ? undefined : openHome}
      tools={{
        chats: full ? undefined : openChats,
        schedules: open?.activity,
        knowledge: open?.memories,
        menu: open?.menu,
      }}
    />
  );
  return tools ? <AmbleTools {...tools} trigger={selector} /> : selector();
}

/**
 * What waits on the person, or, with no computer that keeps Bots connected, that there is none to
 * ask: the shared screen goes back to the start when nobody is signed in, which here means no host.
 * What is answered in its chat is listed above the shared screen; when that is all there is, the
 * shared screen, which would say nothing needs the person, is left out.
 */
function NeedsYouScreen({
  hostId,
  loading,
  params,
}: {
  hostId: string | null;
  loading: boolean;
  params?: Readonly<Record<string, string>>;
}) {
  const { t } = useBotsStrings();
  const spinner = useMemo(() => <QuietSpinner accessibilityLabel={t("Loading")} />, [t]);
  const empty = (
    <EmptyState
      icon={Bell}
      title={t("Needs you")}
      description={t("Connect a computer that keeps Bots to see what needs you.")}
      testID="bots-next-needs-you-empty"
    />
  );
  if (!hostId) return empty;
  // Until the host's list arrives its questions are not known: say so, never "nothing needs you".
  if (loading) {
    return (
      <EmptyState
        title={t("Checking what needs you…")}
        description={t("This fills in once the computer sends its list.")}
        action={spinner}
        testID="bots-next-needs-you-loading"
      />
    );
  }
  return <HostNeedsYou params={params}>{empty}</HostNeedsYou>;
}

/** Needs you on a host; `children` is what the shared screen shows when it cannot read. */
function HostNeedsYou({
  params,
  children,
}: {
  params?: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const shared = useSharedNeedsYou(true);
  return (
    <View style={styles.fill}>
      <AnswerInChat enabled />
      {shared.only ? null : (
        <View style={styles.fill}>
          <Place view="notifications" params={params}>
            {children}
          </Place>
        </View>
      )}
    </View>
  );
}

/**
 * The right pane: one thing beside the chat at a time, the Bot panel when it is open. With nothing
 * to show it is not drawn, and the chat takes the width.
 */
function RightPane({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <View style={styles.right} testID="bots-next-right">
      {children}
    </View>
  );
}

/** Back from the Bot panel to the chat, where the panel takes the chat's place. */
function BackToChat({ onPress }: { onPress(): void }) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.back}>
      <Button
        size="sm"
        variant="ghost"
        leftIcon={BACK}
        onPress={onPress}
        testID="bots-next-bot-panel-back"
      >
        {t("Back to chat")}
      </Button>
    </View>
  );
}

/** Whether a shared screen's route opens a Bot (its page, or its setup with the Bot panel). */
function opensBot(
  route: FrameRoute,
): route is Extract<FrameRoute, { kind: "open-bot" | "bot-panel" }> {
  return route.kind === "open-bot" || route.kind === "bot-panel";
}

/** The Bot panel for `dot` while it is open, else nothing. */
function FrameBotPanel({
  open,
  hosts,
  shownDraftId,
  size,
  ...rest
}: Omit<
  ComponentProps<typeof BotPanel>,
  "hosts" | "shownDraftId" | "group" | "groupKey" | "compact"
> & {
  open: { group?: SpecialistSettingsGroup; key: number } | null;
  hosts?: readonly FrameSettingsHost[];
  shownDraftId?: string | null;
  size: FrameWidth;
}) {
  if (!open) return null;
  return (
    <BotPanel
      {...rest}
      hosts={hosts ?? NO_HOSTS}
      shownDraftId={shownDraftId ?? null}
      group={open.group}
      groupKey={open.key}
      compact={size === "compact"}
    />
  );
}

/** The phone's tab bar: Bots, Chats and Needs you, with how many things wait on the person. */
function FrameTabs({ hostId, loading }: { hostId: string | null; loading: boolean }) {
  const { t } = useBotsStrings();
  const waiting = useNeedsYouCount(Boolean(hostId) && !loading);
  return (
    <NativeTabs>
      {FRAME_TABS.map((tab) => {
        const label = t(tab.label);
        const waits = tab.view === "notifications" && waiting > 0;
        return (
          <NativeTabs.Trigger
            key={tab.name}
            name={tab.name}
            accessibilityLabel={
              waits ? t("{{label}}, {{count}} waiting for you", { label, count: waiting }) : label
            }
          >
            <NativeTabs.Trigger.Label>{label}</NativeTabs.Trigger.Label>
            {waits ? (
              <NativeTabs.Trigger.Badge>
                {waiting > 99 ? "99+" : String(waiting)}
              </NativeTabs.Trigger.Badge>
            ) : null}
          </NativeTabs.Trigger>
        );
      })}
    </NativeTabs>
  );
}

/** A phone tab's own place. */
function TabBody({
  tab,
  params,
  ...column
}: ColumnProps & { tab: SharedView; params?: Readonly<Record<string, string>> }) {
  const { openInCurrent } = column;
  const { t } = useBotsStrings();
  if (tab === "conversations") {
    return (
      <Place view="conversations">
        <NotInPreview
          title={t("Chats")}
          openInCurrent={openInCurrent}
          testID="bots-next-chats-empty"
        />
      </Place>
    );
  }
  if (tab === "notifications") {
    return <NeedsYouScreen hostId={column.hostId} loading={column.loading} params={params} />;
  }
  return <BotsColumn {...column} full />;
}

/** On a phone Needs you is its tab (true); beside the column it takes the chat's place. */
function openNeedsYou(
  requestId: string | null,
  stack: readonly SharedLocation[],
  size: FrameWidth,
): boolean {
  const params: Record<string, string> = requestId ? { requestId } : {};
  if (size === "compact") {
    sharedNavigation.reset({ view: "notifications", params });
    return true;
  }
  sharedNavigation.reset(stack.length > 1 ? stack[0] : { view: "bots", params: NO_PARAMS });
  return false;
}

/** The floating and pinned pets, and the command center's pet actions, as before. */
function FramePets({ dots, dot }: { dots: DotsData["dots"]; dot: Dot | null }) {
  return (
    <>
      <BotPetHost dots={dots} selectedDotId={dot?.id ?? null} />
      <PetCommandCenter dot={dot ?? undefined} setMascot={setBotMascot} />
    </>
  );
}

function setBotMascot(dotId: string, mascot: string | undefined) {
  dotsRepository.change((current) => ({
    ...current,
    dots: current.dots.map((item) => (item.id === dotId ? { ...item, mascot } : item)),
  }));
}

/** What the frame has to say, above its places. */
function NoticeRow({ message }: { message: string }) {
  if (!message) return null;
  return (
    <View style={styles.notice}>
      <Notice tone="info" message={message} />
    </View>
  );
}

function CreatingModal({
  creating,
  close,
  created,
}: {
  creating: "bot" | "project" | null;
  close(): void;
  created(projectId: string): void;
}) {
  if (creating === "bot") return <NewBotModal close={close} />;
  return creating ? <NewProjectModal close={close} created={created} /> : null;
}

/** The New bot or New project modal, while one is open; asking past a limit says so instead. */
function useCreating(data: DotsData, setNotice: (message: string) => void) {
  const { t } = useBotsStrings();
  const [creating, setCreating] = useState<"bot" | "project" | null>(null);
  const bots = data.dots.length;
  const projects = data.projects?.length ?? 0;
  const newBot = useCallback(() => {
    if (bots >= BOT_LIMIT) {
      setNotice(t("Bot limit reached. Delete a bot before adding another."));
      return;
    }
    setNotice("");
    setCreating("bot");
  }, [bots, setNotice, t]);
  const newProject = useCallback(() => {
    if (projects >= PROJECT_LIMIT) {
      setNotice(t("Project limit reached. Delete a project before adding another."));
      return;
    }
    setNotice("");
    setCreating("project");
  }, [projects, setNotice, t]);
  const closeCreating = useCallback(() => setCreating(null), []);
  return { creating, newBot, newProject, closeCreating };
}

function FrameBody({
  data,
  hostId,
  loading = false,
  visible = true,
  hosts,
  linkedBotId,
  linkedPage,
  linkedChat,
  openInCurrent,
  showBotsSettings,
  rosterNotice,
}: BotsFrameProps & { rosterNotice: string }) {
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const { width } = useWindowDimensions();
  const size: FrameWidth = frameWidth(width, compact);
  const { stack } = useSharedNavigation();
  const [botId, setBotId] = useState<string | null>(linkedBotId);
  const [chatPushed, setChatPushed] = useState(Boolean(linkedBotId));
  const [notice, setNotice] = useState("");
  /** Home beside the column, and the request its Needs you opened at; null shows the Bot. */
  const [home, setHome] = useState<{ requestId: string | null } | null>(null);
  /** The Chats list beside the column (a phone has it as a tab). */
  const [chatsOpen, setChatsOpen] = useState(false);
  /** Text Home's Continue put in a Bot's chat, once, unsent. */
  const [textRequest, setTextRequest] = useState<{
    dotId: string;
    key: string;
    text: string;
  } | null>(null);
  const textRequestSequence = useRef(0);
  /** The Bot panel: which Bot, the part of its settings asked for, and a key for each ask. */
  const [panel, setPanel] = useState<{
    dotId: string;
    group?: SpecialistSettingsGroup;
    key: number;
  } | null>(null);
  const panelSequence = useRef(0);
  /** What the Bot panel asked the chat to show or leave. */
  const [chatRequest, setChatRequest] = useState<(BotsChatRequest & { dotId: string }) | null>(
    null,
  );
  const chatRequestSequence = useRef(0);
  const nextChatKey = useCallback(() => {
    chatRequestSequence.current += 1;
    return `chat:${chatRequestSequence.current}`;
  }, []);
  /** The chat each Bot's place shows, so the panel's chat list and computer follow it. */
  const [shownDrafts, setShownDrafts] = useState<Readonly<Record<string, string | null>>>({});
  const dataRef = useRef(data);
  dataRef.current = data;
  useEffect(() => {
    if (linkedBotId) {
      setBotId(linkedBotId);
      setChatPushed(true);
    }
  }, [linkedBotId]);
  useEffect(() => {
    const stop = sharedNavigation.onRefused(() =>
      setNotice(t("That is not part of Amble's Bots.")),
    );
    return () => {
      stop();
    };
  }, [t]);
  // A row of the Chats list or of a Bot's Activity, carried out: that Bot's chat, or a team chat,
  // which is the project's Coordinator's chat.
  const showChatRoute = useCallback(
    (route: ChatRoute) => {
      // A team chat is the project's room, which is its Coordinator's chat: opening it makes the
      // Coordinator the first time, as the current layout does, and adds nothing to the project
      // and gives no grant.
      const found = resolveChatRoute(route, dataRef.current, BOT_LIMIT);
      if (found.kind !== "show") {
        setNotice(
          found.kind === "limit"
            ? t("Bot limit reached. Delete a bot before adding another.")
            : t("This part is not in the new layout yet."),
        );
        return;
      }
      const { makeCoordinatorFor } = found;
      if (
        makeCoordinatorFor &&
        !dotsRepository.change((current) => selectProjectCoordinator(current, makeCoordinatorFor))
      ) {
        setNotice(t("The Bot could not be made. Try again."));
        return;
      }
      setBotId(found.botId);
      setChatPushed(true);
      setHome(null);
      setChatsOpen(false);
      setNotice("");
      if (found.chat) {
        setChatRequest({
          dotId: found.botId,
          key: nextChatKey(),
          action: "open",
          chat: found.chat,
        });
        setPanel(null);
      }
    },
    [nextChatKey, t],
  );
  const { creating, newBot, newProject, closeCreating } = useCreating(data, setNotice);
  // A Bot with a result nobody has seen opens at that chat, however the Bot was asked for.
  const showUnseen = useCallback(
    (id: string) => {
      const run = unseenRunNow(id, dataRef.current.chats);
      if (run) setChatRequest({ dotId: id, key: nextChatKey(), action: "open", chat: run.chat });
    },
    [nextChatKey],
  );
  // Where a shared screen asked to go: the frame opens it in its place and keeps the tab's root.
  useEffect(() => {
    const route = frameRoute(stack);
    if (route.kind === "stay") return;
    // The routines list, a routine and its form stay on the stack: the place draws them. So do
    // Memory, Skills, a skill and the skill note.
    if (route.kind === "routines" || route.kind === "upkeep") return;
    // New chat stays on the stack too: the place draws the choice of whom to talk to.
    if (route.kind === "new-chat") return;
    // New Bot is a modal over wherever it was asked from, so its route leaves the stack at once.
    if (route.kind === "new-bot") {
      sharedNavigation.reset(stack.length > 1 ? stack[0] : undefined);
      newBot();
      return;
    }
    if (route.kind === "tab") {
      sharedNavigation.reset({ view: route.view, params: {} });
      return;
    }
    if (route.kind === "needs-you") {
      if (!openNeedsYou(route.requestId, stack, size)) setHome({ requestId: route.requestId });
      return;
    }
    sharedNavigation.reset(stack[0]);
    // Where Create goes; anything else asked for meanwhile closes the modal too.
    closeCreating();
    if (
      route.kind === "open-room" ||
      route.kind === "open-conversation" ||
      route.kind === "open-chat"
    ) {
      showChatRoute(route);
      return;
    }
    if (opensBot(route)) {
      if (route.kind === "open-bot") showUnseen(route.botId);
      setBotId(route.botId);
      setChatPushed(true);
      setHome(null);
      setChatsOpen(false);
      setNotice("");
      if (route.kind === "bot-panel") {
        panelSequence.current += 1;
        setPanel({ dotId: route.botId, key: panelSequence.current });
      }
    } else {
      setNotice(t("This part is not in the new layout yet."));
    }
  }, [closeCreating, newBot, nextChatKey, showChatRoute, showUnseen, size, stack, t]);
  // Until a Bot is chosen here, a wide window shows the one last open on this device.
  const shownId = botId ?? (size === "compact" ? null : data.selectedDotId);
  const dot = data.dots.find((row) => row.id === shownId) ?? null;
  const shownDotId = dot?.id ?? null;
  const tab = stack[0]?.view ?? "bots";
  const toCurrent = useCallback(() => openInCurrent(), [openInCurrent]);
  const back = useCallback(() => setChatPushed(false), []);
  // Anything that goes somewhere else leaves the routines and New Bot places, which live on the
  // shared stack. A Bot New Bot made and nobody named stays, as today's New Bot leaves it.
  const leaveRoutines = useCallback(() => {
    const { stack: shared } = sharedNavigation.getState();
    if ((routinesAreOpen(shared) || upkeepIsOpen(shared) || newChatIsOpen(shared)) && shared[0]) {
      sharedNavigation.reset(shared[0]);
    }
    setChatsOpen(false);
  }, []);
  const showBot = useCallback(
    (id: string) => {
      leaveRoutines();
      showUnseen(id);
      setBotId(id);
      setChatPushed(true);
      setHome(null);
    },
    [leaveRoutines, showUnseen],
  );
  // The Bot a switching key arrived at, until another is shown: its composer leaves the keyboard be.
  const [keyedBotId, setKeyedBotId] = useState<string | null>(null);
  const showBotByKey = useCallback(
    (id: string) => {
      showBot(id);
      setKeyedBotId(id);
    },
    [showBot],
  );
  useEffect(() => {
    if (keyedBotId !== null && keyedBotId !== shownDotId) setKeyedBotId(null);
  }, [keyedBotId, shownDotId]);
  const openHome = useCallback(() => {
    leaveRoutines();
    setHome({ requestId: null });
  }, [leaveRoutines]);
  const closeHome = useCallback(() => setHome(null), []);
  // The Chats list takes the chat's place beside the column; any other place closes it again.
  const openChats = useCallback(() => {
    leaveRoutines();
    setHome(null);
    setChatsOpen(true);
  }, [leaveRoutines]);
  // A project heading's menu: its team chat is in the Chats list; its settings are in the Projects
  // place of Amble tools, which a Space or page link opens at too.
  const { toolRequest, editProject } = useToolRequests(linkedPage);
  const openTeamChat = useCallback(() => openChats(), [openChats]);
  // Continue on Home: the Bot's chat in this layout, with the message ready in its composer and
  // nothing sent. The request is applied once, after the composer's draft has loaded.
  const continueTo = useCallback(
    (id: string, text: string) => {
      leaveRoutines();
      textRequestSequence.current += 1;
      setTextRequest({ dotId: id, key: `${id}:${textRequestSequence.current}`, text });
      setBotId(id);
      setChatPushed(true);
      setHome(null);
    },
    [leaveRoutines],
  );
  const consumeTextRequest = useCallback((key: string) => {
    setTextRequest((current) => (current?.key === key ? null : current));
  }, []);
  // The chat header's settings button opens or closes the Bot panel; its computer button, and
  // anything that asks for one part of the settings, opens the panel at that part.
  const showBotPanel = useCallback((dotId: string, group?: SpecialistSettingsGroup) => {
    panelSequence.current += 1;
    const key = panelSequence.current;
    setPanel((current) =>
      !group && current?.dotId === dotId ? null : { dotId, ...(group ? { group } : {}), key },
    );
  }, []);
  const closePanel = useCallback(() => setPanel(null), []);
  // From the projects list or a room: that Bot's place, with its panel open at the part asked for.
  const openBotPanel = useCallback(
    (dotId: string, group?: SpecialistSettingsGroup) => {
      showBot(dotId);
      panelSequence.current += 1;
      setPanel({ dotId, ...(group ? { group } : {}), key: panelSequence.current });
    },
    [showBot],
  );
  // The shown Bot may be a project's Coordinator, which makes its place that project's room. The
  // room's pane and the Bot panel share one place beside the chat.
  const room = useFrameRoom({
    data,
    dot,
    size,
    panel,
    uncover: closePanel,
  });
  const openRoom = useCallback(
    (projectId: string) => showChatRoute({ kind: "open-room", projectId }),
    [showChatRoute],
  );
  // A phone's pushed chat: a swipe from the right edge pulls in that Bot's panel, as it does in the
  // current layout; the chat header's settings button does the same for a person who does not swipe.
  const swipeOpenPanel = useCallback(() => {
    if (dot) showBotPanel(dot.id);
  }, [dot, showBotPanel]);
  // Routines: every routine the Bots start by themselves, drawn from the shared stack. Beside the
  // chat the Bot panel stays where it is; without a right pane it gives way to the list.
  const showRoutines = useCallback(
    (id: string) => {
      if (size !== "wide") setPanel(null);
      router.navigate({ pathname: "/routines", params: { botId: id } });
    },
    [size],
  );
  // Memory and Skills: what a Bot remembers and the skills the Bots offer, drawn from the shared
  // stack like routines. Beside the chat the Bot panel stays where it is.
  const showUpkeep = useCallback(
    (place: UpkeepThing, id: string) => {
      if (size !== "wide") setPanel(null);
      router.navigate({ pathname: `/${place}`, params: { botId: id } });
    },
    [size],
  );
  // Apps: the Bot's own settings, where its connections are chosen. The place gives way to them.
  const showAppSettings = useCallback(
    (id: string) => {
      leaveRoutines();
      showBotPanel(id, "capabilities");
    },
    [leaveRoutines, showBotPanel],
  );
  // The panel's chat list opens a chat in the Bot's place; on a phone that is back over the panel.
  const openChatHere = useCallback(
    (chat: DotChat) => {
      setChatRequest({ dotId: chat.dotId, key: nextChatKey(), action: "open", chat });
      if (size !== "wide") setPanel(null);
    },
    [nextChatKey, size],
  );
  const leaveChat = useCallback(
    (dotId: string, draftId: string) =>
      setChatRequest({ dotId, key: nextChatKey(), action: "leave", draftId }),
    [nextChatKey],
  );
  // The Bot's empty start composer in its chat place, with nothing sent: where "learn from a new
  // chat" lands.
  const startChat = useCallback(
    (id: string) => {
      leaveRoutines();
      setBotId(id);
      setChatPushed(true);
      setHome(null);
      setPanel(null);
      setChatRequest({ dotId: id, key: nextChatKey(), action: "new" });
    },
    [leaveRoutines, nextChatKey],
  );
  // A chat started from elsewhere (a page): its Bot's place, with that chat shown.
  const openBotChat = useCallback(
    (chat: DotChat) => {
      leaveRoutines();
      setBotId(chat.dotId);
      setChatPushed(true);
      setHome(null);
      setChatRequest({ dotId: chat.dotId, key: nextChatKey(), action: "open", chat });
    },
    [leaveRoutines, nextChatKey],
  );
  useLinkedChat({
    botId: linkedBotId,
    link: linkedChat,
    dataRef,
    openChat: openBotChat,
    showBotPanel,
    say: setNotice,
  });
  const consumeChatRequest = useCallback((key: string) => {
    setChatRequest((current) => (current?.key === key ? null : current));
  }, []);
  const showShownChat = useCallback((dotId: string, draftId: string | null) => {
    setShownDrafts((current) =>
      current[dotId] === draftId ? current : { ...current, [dotId]: draftId },
    );
  }, []);
  const homeParams = useMemo(
    () => (home?.requestId ? { requestId: home.requestId } : NO_PARAMS),
    [home?.requestId],
  );
  const homeMessage = useMemo(
    () => <HomeMessage data={data} continueTo={continueTo} newBot={newBot} />,
    [continueTo, data, newBot],
  );
  const homeNeedsYou = useMemo(
    () => <NeedsYouScreen hostId={hostId} loading={loading} params={homeParams} />,
    [homeParams, hostId, loading],
  );
  const showMemory = useCallback((id: string) => showUpkeep("memory", id), [showUpkeep]);
  const projectCreated = useCallback(
    (id: string) => {
      closeCreating();
      editProject(id);
    },
    [closeCreating, editProject],
  );
  const column: ColumnProps = {
    data,
    tools: showBotsSettings
      ? {
          data,
          botId: shownDotId,
          showBot,
          showMemory,
          showBotsSettings,
          openInCurrent: toCurrent,
          hosts: hosts ?? NO_HOSTS,
          openChat: openBotChat,
          notify: setNotice,
          showBotPanel: openBotPanel,
          showRoutines,
          openRoom,
          request: toolRequest,
        }
      : undefined,
    hostId,
    loading,
    atLimit: data.dots.length >= BOT_LIMIT,
    selectedDotId: home ? null : shownDotId,
    openInCurrent: toCurrent,
    notify: setNotice,
    openRoom,
    newBot,
    newProject,
    openHome,
    openChats,
  };
  const noticeRow = <NoticeRow message={notice || rosterNotice} />;

  const panelFor = (target: Dot) => (panel?.dotId === target.id ? panel : null);
  const chatPlace = (target: Dot, onBack?: () => void, covered?: boolean) => (
    <BotsChat
      onScreen={visible && !covered && !creating}
      reachedByKey={keyedBotId === target.id}
      key={target.id}
      data={data}
      dot={target}
      hostId={hostId}
      loading={loading}
      size={size}
      onBack={onBack}
      openInCurrent={openInCurrent}
      showBotPanel={showBotPanel}
      panelOpen={Boolean(panelFor(target))}
      chatRequest={chatRequest?.dotId === target.id ? chatRequest : undefined}
      onChatRequestApplied={consumeChatRequest}
      onShownChat={showShownChat}
      textRequest={textRequest?.dotId === target.id ? textRequest : undefined}
      onTextRequestApplied={consumeTextRequest}
    />
  );
  // The shown Bot's panel: beside the chat on a wide window, else in its place with Back to chat.
  const botPanel = (target: Dot, top?: ReactNode) => (
    <FrameBotPanel
      key={target.id}
      open={panelFor(target)}
      data={data}
      dot={target}
      hosts={hosts}
      shownDraftId={shownDrafts[target.id]}
      size={size}
      close={closePanel}
      openChat={openChatHere}
      chatGone={leaveChat}
      openInCurrent={openInCurrent}
      showRoutines={showRoutines}
      showUpkeep={showUpkeep}
      notify={setNotice}
      top={top}
    />
  );
  const backToChat = <BackToChat onPress={closePanel} />;
  const roomPaneFor = () =>
    room.project && room.shown ? (
      <RoomPane
        data={data}
        project={room.project}
        hosts={hosts ?? NO_HOSTS}
        showBot={showBot}
        showBotPanel={openBotPanel}
        showRoutines={showRoutines}
        openRoom={openRoom}
        openChat={openBotChat}
        notify={setNotice}
        close={room.close}
      />
    ) : null;
  const routinesOpen = routinesAreOpen(stack);
  const upkeepOpen = upkeepIsOpen(stack);
  const newChatOpen = newChatIsOpen(stack);
  const newChatPlace = <ChatsPlace view="new-conversation" close={leaveRoutines} />;
  const chatsPlace = <ChatsPlace view="conversations" close={leaveRoutines} />;
  const routinesPlace = (
    <RoutinesPlace
      stack={stack}
      data={data}
      hostId={hostId}
      botId={shownDotId}
      openChat={openChatHere}
      notify={setNotice}
    />
  );
  const upkeepPlace = (
    <UpkeepPlace
      stack={stack}
      data={data}
      hostId={hostId}
      botId={shownDotId}
      openInCurrent={openInCurrent}
      showSettings={showAppSettings}
      notify={setNotice}
      startChat={startChat}
    />
  );
  // Beside the chat: the shown Bot's panel, while no Home covers the chat.
  const besideChat = () => {
    if (!dot || home) return null;
    if (panelFor(dot)) return botPanel(dot);
    return chatsOpen || newChatOpen ? null : roomPaneFor();
  };
  // Without a right pane the chat stays mounted under the panel, so its drafts and caret are kept.
  const chatWithPanel = (target: Dot, onBack?: () => void) => {
    let shown: ReactNode = null;
    if (size !== "wide") {
      shown = panelFor(target) ? botPanel(target, backToChat) : roomPaneFor();
    }
    const chat = chatPlace(target, onBack, Boolean(shown));
    return (
      <>
        <View style={shown ? styles.hidden : styles.fill}>
          <FrameRoom data={data} room={room} openBot={showBot}>
            {chat}
          </FrameRoom>
        </View>
        {shown}
      </>
    );
  };

  // A phone: the routines, Memory or Skills place, a pushed chat, or the tabs, in that order.
  const compactBody = () => {
    if (routinesOpen || upkeepOpen || newChatOpen) {
      let place = routinesPlace;
      if (newChatOpen) place = newChatPlace;
      else if (upkeepOpen) place = upkeepPlace;
      return (
        <View style={styles.root} testID={`bots-next-frame-${size}`}>
          {noticeRow}
          <View style={styles.fill}>{place}</View>
        </View>
      );
    }
    if (chatPushed && dot) {
      return (
        <View style={styles.root} testID={`bots-next-frame-${size}`}>
          <BotSettingsSwipeSurface enabled={!panelFor(dot) && !room.shown} onOpen={swipeOpenPanel}>
            {chatWithPanel(dot, back)}
          </BotSettingsSwipeSurface>
        </View>
      );
    }
    return (
      <View style={styles.root} testID={`bots-next-frame-${size}`}>
        {noticeRow}
        <View style={styles.fill}>
          <TabBody tab={tab} params={stack[0]?.params} {...column} message={homeMessage} />
        </View>
        <FrameTabs hostId={hostId} loading={loading} />
      </View>
    );
  };
  // Beside the column: the routines place, Home, or the Bot's chat takes the chat's place.
  const mainPlace = () => {
    if (newChatOpen) return <View style={styles.place}>{newChatPlace}</View>;
    if (chatsOpen) return <View style={styles.place}>{chatsPlace}</View>;
    if (upkeepOpen) return <View style={styles.place}>{upkeepPlace}</View>;
    if (routinesOpen) return <View style={styles.place}>{routinesPlace}</View>;
    if (home || !dot) {
      return (
        <BotsHome
          data={data}
          hostId={hostId}
          loading={loading}
          showBot={showBot}
          continueTo={continueTo}
          newBot={newBot}
          openTeam={openTeamChat}
          onClose={dot ? closeHome : undefined}
          needsYou={homeNeedsYou}
        />
      );
    }
    return <View style={styles.place}>{chatWithPanel(dot)}</View>;
  };
  // The window's top-right corner belongs to whatever is drawn last in the row.
  const besideBody = () => {
    const beside = size === "wide" ? besideChat() : null;
    return (
      <View style={styles.root} testID={`bots-next-frame-${size}`}>
        {noticeRow}
        <View style={styles.row}>
          <BotsColumn {...column} full={false} />
          <WindowChromeRegion corners={beside ? "top-left" : "both"}>
            {mainPlace()}
          </WindowChromeRegion>
          <WindowChromeRegion corners="top-right">
            <RightPane>{beside}</RightPane>
          </WindowChromeRegion>
        </View>
      </View>
    );
  };
  return (
    <BotGroups data={data} openTeamChat={openTeamChat} editProject={editProject}>
      <FramePets dots={data.dots} dot={dot} />
      <BotSwitchKeys
        data={data}
        hostId={hostId}
        currentId={shownDotId}
        enabled={visible && !creating}
        show={showBotByKey}
      />
      {size === "compact" ? compactBody() : besideBody()}
      <CreatingModal creating={creating} close={closeCreating} created={projectCreated} />
    </BotGroups>
  );
}

/** What opens Amble tools at a place from outside its menu: a project heading, or a page link. */
function useToolRequests(linkedPage: BotsFrameProps["linkedPage"]) {
  const [toolRequest, setToolRequest] = useState<AmbleToolRequest | null>(null);
  const linkedSpace = linkedPage?.spaceId;
  const linkedPageId = linkedPage?.pageId;
  useEffect(() => {
    if (!linkedSpace) return;
    setToolRequest((current) => ({
      tool: "spaces",
      spaceId: linkedSpace,
      pageId: linkedPageId,
      key: (current?.key ?? 0) + 1,
    }));
  }, [linkedSpace, linkedPageId]);
  const editProject = useCallback(
    (projectId: string) =>
      setToolRequest((current) => ({
        tool: "projects",
        projectId,
        key: (current?.key ?? 0) + 1,
      })),
    [],
  );
  return { toolRequest, editProject };
}

/** Once the host's first list arrives, what waits is read again from it, not kept from before. */
function useReadAgainWhenListed(loading: boolean) {
  const queries = useQueryClient();
  const wasLoading = useRef(loading);
  useEffect(() => {
    if (wasLoading.current && !loading) readKindsAgain(queries, ["approvals", "needsYou"]);
    wasLoading.current = loading;
  }, [loading, queries]);
}

export function BotsFrame(props: BotsFrameProps) {
  const [notice, setNotice] = useState("");
  const loading = props.loading ?? false;
  useReadAgainWhenListed(loading);
  // Edit settings opens the Bot with its Bot panel, through the shared router as a Bot's setup.
  const edit = useCallback(
    (id: string) => router.push({ pathname: "/bot-setup", params: { botId: id } }),
    [],
  );
  // The menu's Open goes where a tile's own press goes: through the shared router.
  const open = useCallback(
    (id: string) => router.push({ pathname: "/bot", params: { botId: id } }),
    [],
  );
  // Each Bot's face is its chosen pet, moving as its agent works or waits, as in the current
  // layout.
  return (
    <MascotChoiceProvider dots={props.data.dots}>
      <MascotStatusProvider dots={props.data.dots} chats={props.data.chats}>
        <BotTilesProvider
          data={props.data}
          hostId={props.hostId}
          loading={loading}
          onOpen={open}
          onEdit={edit}
          notify={setNotice}
        >
          <FrameBody {...props} rosterNotice={notice} />
        </BotTilesProvider>
      </MascotStatusProvider>
    </MascotChoiceProvider>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  row: { flex: 1, minHeight: 0, flexDirection: "row" },
  fill: { flex: 1, minHeight: 0 },
  notice: { paddingHorizontal: theme.spacing[3], paddingTop: theme.spacing[3] },
  place: { flex: 1, minWidth: 0, minHeight: 0 },
  hidden: { display: "none" },
  back: {
    alignItems: "flex-start",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  right: {
    width: RIGHT_PANE_WIDTH,
    minHeight: 0,
    borderLeftWidth: theme.borderWidth[1],
    borderLeftColor: botsColor(theme, "border"),
    backgroundColor: botsColor(theme, "background"),
  },
}));
