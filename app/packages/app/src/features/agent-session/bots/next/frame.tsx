// The new Bots layout (`DESIGN.md` §2): on a wide frame the Bot selector and the chat, with the
// right pane (the shown Bot's panel) beside them only while it has something to show; on a medium
// frame the selector and the chat; when the frame is too narrow for that (a phone, or a docked app
// sidebar leaving too little room) the tabs Bots and Chats, with a Bot's chat pushed over
// them. The selector is v0.2.4's "Messages" list and icon foot (`selector.tsx`).
// Shared screens fill the other places through `screens.ts`; the chat body itself stays Amble's
// composer and agent panel. Beside the selector, Home (`home.tsx`) takes the chat's place while no
// Bot is open, and opens from the "Messages" heading; a notification's link opens Needs you there.
// On a phone Home is the Bots tab and Needs you opens over it from Home. Without a right pane,
// the Bot panel takes the chat's place. New bot and New project open in a modal over what is shown.
import ArrowLeft from "lucide-react-native/icons/arrow-left";
import Bell from "lucide-react-native/icons/bell";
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
import { ScrollView, useWindowDimensions, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { WindowControlsStrip } from "@/components/desktop/window-controls-strip";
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
import { useKeepMutedBotsQuiet } from "../settings/use-bot-status-port";
import { readKindsAgain } from "../seams/live";
import { HostedNeedsYou, useHostedNeedsYouCount } from "@/features/providers/hosted/chat";
import { AnswerInChat, useNeedsYouCount, useSharedNeedsYou } from "./answer-in-chat";
import { HandoffRecoveryBoard } from "../handoff-recovery";
import { useMarkBotsSeen } from "../use-bots-unread";
import { useLinkedChat, type LinkedChat } from "./linked-chat";
import { AmbleTools, type AmbleToolOpeners, type AmbleToolRequest } from "./amble-tools";
import { BotGroups } from "./bot-groups";
import { BotTilesProvider } from "./bot-tiles";
import { resolveChatRoute, type ChatRoute } from "./chat-route";
import { ChatsPlace } from "./chats-place";
import { BotsHome, BotsHomePage, type BotsHomePageProps } from "./home";
import { botsColor } from "../kit/tokens";
import type { SpecialistSettingsGroup } from "../dot-home";
import type { BotsCompanionRequest, BotsCompanionView } from "../computer/companion-view";
import type { Dot, DotChat, DotsData } from "../model";
import { BotSettingsSwipeSurface } from "../settings-swipe";
import { BotPanel } from "./bot-panel";
import { useBotPanelEscape } from "./panel-escape";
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
import { KnowledgePlace } from "./knowledge-place";
import type { UpkeepThing } from "./bot-panel-model";

const QuietSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: botsColor(theme, "muted-foreground"),
}));
const BACK = buttonGlyph(ArrowLeft);
const NO_HOSTS: readonly FrameSettingsHost[] = [];

export interface BotsFrameProps {
  data: DotsData;
  /** Computers that cannot be reached: under the Bots list, or above a phone's tabs. */
  hostNotice?: ReactNode;
  /** The host the shared screens read from, or null when none that keeps Bots is connected. */
  hostId: string | null;
  /**
   * The host's first list of agents has not arrived yet (after a reload, say): what waits on the
   * person and which Bots are working are not known, so nothing claims either until it does.
   */
  loading?: boolean;
  /** A Bot a link opened (`/dots?specialist=`); on a phone its chat is pushed over the tabs. */
  linkedBotId: string | null;
  /** Words a link asked to place in a Bot's box, unsent. */
  linkedAsk?: { dotId: string; text: string } | null;
  /** An agent address a link handed New Bot. */
  linkedAgent?: string | null;
  onLinkedAgentTaken?(): void;
  onLinkedAskTaken?(): void;
  /** A Space or page a link opened (`/dots?space=&page=`); it opens in the Spaces place. */
  linkedPage?: { spaceId: string; pageId?: string } | null;
  /** A chat a link names (`&conversation=`), shown with the Bot's computer when `panel` says so. */
  linkedChat?: LinkedChat | null;
  /** The computers New Bot can put a Bot on. */
  hosts?: readonly CreateBotHost[];
  /** Opens Bots settings (the computer's Bots page in Settings). */
  showBotsSettings?(): void;
  /** Whether the Bots route is the one in front, so its keys are its own. */
  focused?: boolean;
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

interface ColumnProps {
  data: DotsData;
  hostNotice?: ReactNode;
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading: boolean;
  /** The device holds as many Bots as it can (64). */
  atLimit: boolean;
  /** The Bot whose chat is shown. */
  selectedDotId: string | null;
  notify(message: string): void;
  openRoom(projectId: string): void;
  newBot(): void;
  newProject(): void;
  browseTemplates(): void;
  /** Opens Home beside the selector; on a phone the Bots tab is Home. */
  openHome?: () => void;
  /** Opens the Chats list beside the selector; on a phone Chats is a tab. */
  openChats?: () => void;
  /** What Amble's tools need; absent where Bots settings cannot open. */
  tools?: Omit<ComponentProps<typeof AmbleTools>, "trigger"> & {
    showBotsSettings(): void;
  };
}

/** The Bot selector, its foot opening Amble's own tools one by one. */
function BotsColumn({ openHome, openChats, tools, ...rest }: ColumnProps) {
  const selector = (open?: AmbleToolOpeners) => (
    <BotsSelector
      {...rest}
      openHome={openHome}
      tools={{
        chats: openChats,
        schedules: open?.activity,
        knowledge: open?.memories,
        spaces: open?.spaces,
        settings: open ? tools?.showBotsSettings : undefined,
      }}
    />
  );
  return tools ? <AmbleTools {...tools} trigger={selector} /> : selector();
}

function openChatsTab() {
  sharedNavigation.reset({ view: "conversations", params: NO_PARAMS });
}

/** A phone's Bots tab: the Home page, its foot opening Amble's own tools. */
function PhoneHome({
  tools,
  ...page
}: Omit<BotsHomePageProps, "tools" | "alone"> & Pick<ColumnProps, "tools">) {
  const home = (open?: AmbleToolOpeners) => (
    <BotsHomePage
      {...page}
      alone
      tools={
        open
          ? {
              chats: openChatsTab,
              schedules: open.activity,
              knowledge: open.memories,
              spaces: open.spaces,
              settings: tools?.showBotsSettings,
            }
          : undefined
      }
    />
  );
  return tools ? <AmbleTools {...tools} trigger={home} /> : home();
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
  return (
    <HostNeedsYou hostId={hostId} params={params}>
      {empty}
    </HostNeedsYou>
  );
}

/** Needs you on a host; `children` is what the shared screen shows when it cannot read. */
function HostNeedsYou({
  hostId,
  params,
  children,
}: {
  hostId: string | null;
  params?: Readonly<Record<string, string>>;
  children: ReactNode;
}) {
  const hostedCount = useHostedNeedsYouCount(hostId ?? "");
  const shared = useSharedNeedsYou(true, hostedCount);
  return (
    <View style={styles.fill}>
      <AnswerInChat enabled />
      {hostId ? (
        <ScrollView
          style={styles.needsHandoffs}
          contentContainerStyle={styles.needsHandoffsContent}
        >
          <HostedNeedsYou serverId={hostId} />
          <HandoffRecoveryBoard serverId={hostId} active />
        </ScrollView>
      ) : null}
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
function BackToChat({
  onPress,
  testID = "bots-next-bot-panel-back",
}: {
  onPress(): void;
  testID?: string;
}) {
  const { t } = useBotsStrings();
  return (
    <View style={styles.back}>
      <Button size="sm" variant="ghost" leftIcon={BACK} onPress={onPress} testID={testID}>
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
  openCompanion,
  ...rest
}: Omit<
  ComponentProps<typeof BotPanel>,
  "hosts" | "shownDraftId" | "group" | "groupKey" | "compact" | "openCompanion"
> & {
  open: { group?: SpecialistSettingsGroup; key: number } | null;
  hosts?: readonly FrameSettingsHost[];
  shownDraftId?: string | null;
  size: FrameWidth;
  openCompanion?(view: BotsCompanionView): void;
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
      openCompanion={openCompanion}
    />
  );
}

/** The phone's tab bar: Bots and Chats, the Bots tab badged with how many things wait on the person. */
function FrameTabs({ hostId, loading }: { hostId: string | null; loading: boolean }) {
  const { t } = useBotsStrings();
  const waiting = useNeedsYouCount(Boolean(hostId) && !loading);
  return (
    <NativeTabs>
      {FRAME_TABS.map((tab) => {
        const label = t(tab.label);
        const waits = tab.view === "bots" && waiting > 0;
        return (
          <NativeTabs.Trigger
            key={tab.name}
            name={tab.name}
            accessibilityLabel={
              waits
                ? t("{{label}}, {{count}} waiting for you", {
                    label,
                    count: waiting,
                  })
                : label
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
  children,
}: {
  tab: SharedView;
  /** The Bots tab: Home. */
  children: ReactNode;
}) {
  if (tab === "conversations") {
    return (
      <Place view="conversations">
        <View />
      </Place>
    );
  }
  return children;
}

/** Needs you takes the Bots page's place, on a phone and beside the column alike. */
function openNeedsYou(stack: readonly SharedLocation[]) {
  sharedNavigation.reset(stack.length > 1 ? stack[0] : { view: "bots", params: NO_PARAMS });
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

const PLACE_STRIP = "bots-next-place-window-strip";

/** A place with no header of its own that keeps clear of the window buttons, unlike a chat. */
function underWindowControls(place: ReactNode) {
  return (
    <View style={styles.place}>
      <WindowControlsStrip testID={PLACE_STRIP} />
      {place}
    </View>
  );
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
  agentAddress,
  close,
  created,
}: {
  creating: Creating;
  agentAddress?: string;
  close(): void;
  created(projectId: string): void;
}) {
  if (creating === "bot" || creating === "template")
    return (
      <NewBotModal close={close} templates={creating === "template"} agentAddress={agentAddress} />
    );
  return creating ? <NewProjectModal close={close} created={created} /> : null;
}

type Creating = "bot" | "template" | "project" | null;

/** The New bot or New project modal, while one is open; asking past a limit says so instead. */
function useCreating(data: DotsData, setNotice: (message: string) => void) {
  const { t } = useBotsStrings();
  const [creating, setCreating] = useState<Creating>(null);
  const [agentAddress, setAgentAddress] = useState<string>();
  const bots = data.dots.length;
  const projects = data.projects?.length ?? 0;
  const openNewBot = useCallback(
    (as: "bot" | "template") => {
      setAgentAddress(undefined);
      if (bots >= BOT_LIMIT) {
        setNotice(t("Bot limit reached. Delete a bot before adding another."));
        return;
      }
      setNotice("");
      setCreating(as);
    },
    [bots, setNotice, t],
  );
  const newBot = useCallback(() => openNewBot("bot"), [openNewBot]);
  const browseTemplates = useCallback(() => openNewBot("template"), [openNewBot]);
  /** New Bot, asked by a link to connect the agent at `address`. */
  const newAgentBot = useCallback(
    (address: string) => {
      newBot();
      setAgentAddress(address);
    },
    [newBot],
  );
  const newProject = useCallback(() => {
    if (projects >= PROJECT_LIMIT) {
      setNotice(t("Project limit reached. Delete a project before adding another."));
      return;
    }
    setNotice("");
    setCreating("project");
  }, [projects, setNotice, t]);
  const closeCreating = useCallback(() => setCreating(null), []);
  return {
    creating,
    agentAddress,
    newBot,
    browseTemplates,
    newAgentBot,
    newProject,
    closeCreating,
  };
}

function FrameBody({
  data,
  hostNotice,
  hostId,
  loading = false,
  hosts,
  linkedBotId,
  linkedAsk,
  linkedAgent,
  onLinkedAgentTaken,
  onLinkedAskTaken,
  linkedPage,
  linkedChat,
  showBotsSettings,
  focused,
  rosterNotice,
}: BotsFrameProps & { rosterNotice: string }) {
  const { t } = useBotsStrings();
  const compact = useIsCompactFormFactor();
  const { width: windowWidth } = useWindowDimensions();
  // The app's own sidebar is not part of the frame's width. Measure the frame itself: a 800px
  // window with the docked Projects sidebar only gives Bots about 420px, not 800.
  const [frameWidthPx, setFrameWidthPx] = useState(windowWidth);
  const onFrameLayout = useCallback((event: { nativeEvent: { layout: { width: number } } }) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0) setFrameWidthPx((current) => (Math.abs(current - next) > 0.5 ? next : current));
  }, []);
  const size: FrameWidth = frameWidth(frameWidthPx, compact);
  useKeepMutedBotsQuiet(data.chats);
  const { stack } = useSharedNavigation();
  const [botId, setBotId] = useState<string | null>(linkedBotId);
  const [chatPushed, setChatPushed] = useState(Boolean(linkedBotId));
  const [notice, setNotice] = useState("");
  /** Home beside the column, or its Needs you at the request asked for; null shows the Bot. */
  const [home, setHome] = useState<{
    needsYou: boolean;
    requestId: string | null;
  } | null>(null);
  /** The Chats list beside the column (a phone has it as a tab). */
  const [chatsOpen, setChatsOpen] = useState(false);
  /** Text Home's Continue put in a Bot's chat, once, unsent. */
  const [textRequest, setTextRequest] = useState<{
    dotId: string;
    key: string;
    text: string;
    append?: boolean;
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
  /** A companion view the Bot panel or settings asked the chat beside it to show. */
  const [companionRequest, setCompanionRequest] = useState<BotsCompanionRequest | null>(null);
  const companionSequence = useRef(0);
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
      // Coordinator the first time, and adds nothing to the project
      // and gives no grant.
      const found = resolveChatRoute(route, dataRef.current, BOT_LIMIT);
      if (found.kind !== "show") {
        setNotice(
          found.kind === "limit"
            ? t("Bot limit reached. Delete a bot before adding another.")
            : t("This conversation is not on this device."),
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
  const {
    creating,
    agentAddress,
    newBot,
    browseTemplates,
    newAgentBot,
    newProject,
    closeCreating,
  } = useCreating(data, setNotice);
  useEffect(() => {
    if (!linkedAgent) return;
    newAgentBot(linkedAgent);
    onLinkedAgentTaken?.();
  }, [linkedAgent, newAgentBot, onLinkedAgentTaken]);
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
      openNeedsYou(stack);
      setHome({ needsYou: true, requestId: route.requestId });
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
      setBotId(route.botId);
      setChatPushed(true);
      setHome(null);
      setChatsOpen(false);
      setNotice("");
      if (route.kind === "open-bot" && route.fresh) {
        setChatRequest({ dotId: route.botId, key: nextChatKey(), action: "new" });
      }
      if (route.kind === "bot-panel") {
        panelSequence.current += 1;
        setPanel({ dotId: route.botId, key: panelSequence.current });
      }
    } else {
      setNotice(t("That is not part of Amble's Bots."));
    }
  }, [closeCreating, newBot, nextChatKey, showChatRoute, stack, t]);
  // Until a Bot is chosen here, a wide window shows the one last open on this device.
  const shownId = botId ?? (size === "compact" ? null : data.selectedDotId);
  const dot = data.dots.find((row) => row.id === shownId) ?? null;
  const shownDotId = dot?.id ?? null;
  const tab = stack[0]?.view ?? "bots";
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
  const requestCompanion = useCallback(
    (id: string, view: BotsCompanionView) => {
      leaveRoutines();
      setBotId(id);
      setChatPushed(true);
      setHome(null);
      setPanel(null);
      companionSequence.current += 1;
      setCompanionRequest({
        key: `companion:${companionSequence.current}`,
        dotId: id,
        view,
      });
    },
    [leaveRoutines],
  );
  const consumeCompanionRequest = useCallback((key: string) => {
    setCompanionRequest((current) => (current?.key === key ? null : current));
  }, []);
  const showBot = useCallback(
    (id: string) => {
      leaveRoutines();
      setBotId(id);
      setChatPushed(true);
      setHome(null);
    },
    [leaveRoutines],
  );
  const openHome = useCallback(() => {
    leaveRoutines();
    setHome({ needsYou: false, requestId: null });
  }, [leaveRoutines]);
  const closeHome = useCallback(() => setHome(null), []);
  const showNeedsYou = useCallback(() => {
    openNeedsYou(sharedNavigation.getState().stack);
    setHome({ needsYou: true, requestId: null });
  }, []);
  const closeNeedsYou = useCallback(() => setHome({ needsYou: false, requestId: null }), []);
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
    (id: string, text: string, append?: boolean) => {
      leaveRoutines();
      textRequestSequence.current += 1;
      setTextRequest({
        dotId: id,
        key: `${id}:${textRequestSequence.current}`,
        text,
        append,
      });
      setBotId(id);
      setChatPushed(true);
      setHome(null);
    },
    [leaveRoutines],
  );
  // A link's words go below anything already typed, and the person is told where they came from.
  useEffect(() => {
    if (!linkedAsk) return;
    continueTo(linkedAsk.dotId, linkedAsk.text, true);
    setNotice(t("A link put this text in the box. Nothing is sent until you press Send."));
    onLinkedAskTaken?.();
  }, [continueTo, linkedAsk, onLinkedAskTaken, t]);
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
      setPanel({
        dotId,
        ...(group ? { group } : {}),
        key: panelSequence.current,
      });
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
  useMarkBotsSeen(data, home ? null : shownDotId, room.project?.id ?? null);
  // The chat header's sidebar button closes the project settings when they are the sidebar shown,
  // and closes both when the Bot panel sits over them.
  const showChatSettings = useCallback(
    (dotId: string, group?: SpecialistSettingsGroup) => {
      if (!group && room.project && dot && dotId === dot.id) {
        if (panel?.dotId === dotId) {
          closePanel();
          room.close();
          return;
        }
        if (room.shown) {
          room.close();
          return;
        }
      }
      showBotPanel(dotId, group);
    },
    [closePanel, dot, panel, room, showBotPanel],
  );
  const openRoom = useCallback(
    (projectId: string) => showChatRoute({ kind: "open-room", projectId }),
    [showChatRoute],
  );
  // A phone's pushed chat: a swipe from the right edge pulls in that Bot's panel; the chat header's
  // settings button does the same for a person who does not swipe.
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
  const [skillsBot, setSkillsBot] = useState<string | null>(null);
  const closeSkills = useCallback(() => setSkillsBot(null), []);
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
      setChatRequest({
        dotId: chat.dotId,
        key: nextChatKey(),
        action: "open",
        chat,
      });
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
      setChatRequest({
        dotId: chat.dotId,
        key: nextChatKey(),
        action: "open",
        chat,
      });
    },
    [leaveRoutines, nextChatKey],
  );
  // A chat moving to another Bot is written in that Bot's empty chat.
  const openBotNewChat = useCallback(
    (dotId: string) => {
      leaveRoutines();
      setBotId(dotId);
      setChatPushed(true);
      setHome(null);
      setPanel(null);
      setChatRequest({ dotId, key: nextChatKey(), action: "new" });
    },
    [leaveRoutines, nextChatKey],
  );
  useLinkedChat({
    botId: linkedBotId,
    link: linkedChat,
    dataRef,
    openChat: openBotChat,
    showBotPanel,
    openPlace: showUpkeep,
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
    hostNotice,
    tools: showBotsSettings
      ? {
          data,
          showBot,
          showMemory,
          showBotsSettings,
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
    notify: setNotice,
    openRoom,
    newBot,
    newProject,
    browseTemplates,
    openHome: size === "compact" ? undefined : openHome,
    openChats,
  };
  const homePage = {
    data,
    hostId,
    loading,
    showBot,
    editBot: openBotPanel,
    continueTo,
    newBot,
    newProject,
    openRoom,
    editProject,
    openNeedsYou: showNeedsYou,
    notify: setNotice,
  };
  const noticeRow = <NoticeRow message={notice || rosterNotice} />;

  const panelFor = (target: Dot) => (panel?.dotId === target.id ? panel : null);
  const chatPlace = (target: Dot, onBack?: () => void) => (
    <BotsChat
      key={target.id}
      data={data}
      dot={target}
      hostId={hostId}
      loading={loading}
      size={size}
      onBack={onBack}
      showBotPanel={showChatSettings}
      openBot={openBotNewChat}
      openBotChat={openBotChat}
      panelOpen={Boolean(panelFor(target))}
      chatRequest={chatRequest?.dotId === target.id ? chatRequest : undefined}
      onChatRequestApplied={consumeChatRequest}
      onShownChat={showShownChat}
      textRequest={textRequest?.dotId === target.id ? textRequest : undefined}
      onTextRequestApplied={consumeTextRequest}
      companionRequest={companionRequest?.dotId === target.id ? companionRequest : undefined}
      onCompanionRequestApplied={consumeCompanionRequest}
    />
  );
  // The shown Bot's panel: beside the chat on a wide window, else in its place with Back to chat.
  const botPanel = (target: Dot, top?: ReactNode, open = panelFor(target)) => (
    <FrameBotPanel
      key={target.id}
      open={open}
      data={data}
      dot={target}
      hosts={hosts}
      shownDraftId={shownDrafts[target.id]}
      size={size}
      close={closePanel}
      openChat={openChatHere}
      chatGone={leaveChat}
      showRoutines={showRoutines}
      showUpkeep={showUpkeep}
      openSkills={setSkillsBot}
      notify={setNotice}
      top={top}
      openCompanion={(view) => requestCompanion(target.id, view)}
    />
  );
  const backToChat = <BackToChat onPress={closePanel} />;
  const backFromRoom = <BackToChat onPress={room.close} testID="bots-next-room-back" />;
  const roomPaneFor = (top?: ReactNode) =>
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
        shownDraftId={(dot && shownDrafts[dot.id]) ?? null}
        chatGone={leaveChat}
        showUpkeep={showUpkeep}
        notify={setNotice}
        top={top}
        close={room.close}
      />
    ) : null;
  const routinesOpen = routinesAreOpen(stack);
  const upkeepOpen = upkeepIsOpen(stack);
  const newChatOpen = newChatIsOpen(stack);
  useBotPanelEscape(
    {
      size,
      focused,
      home,
      dot,
      panel,
      covering: [routinesOpen, upkeepOpen, newChatOpen, chatsOpen],
      chatPushed,
    },
    closePanel,
  );
  // A phone's Chats list is a tab, so only a wider window has one open beneath New chat.
  const newChatPlace = (
    <ChatsPlace
      view="new-conversation"
      close={leaveRoutines}
      overChats={size !== "compact" && chatsOpen}
    />
  );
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
  // A phone's pushed chat leaves the Bot panel to its drawer (`drawer`).
  const chatWithPanel = (target: Dot, onBack?: () => void, drawer = false) => {
    let shown: ReactNode = null;
    if (size !== "wide") {
      shown =
        !drawer && panelFor(target) ? botPanel(target, backToChat) : roomPaneFor(backFromRoom);
    }
    const chat = chatPlace(target, onBack);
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
        <View style={styles.root} testID={`bots-next-frame-${size}`} onLayout={onFrameLayout}>
          <WindowControlsStrip testID={PLACE_STRIP} />
          {noticeRow}
          <View style={styles.fill}>{place}</View>
        </View>
      );
    }
    if (chatPushed && dot) {
      return (
        <View style={styles.root} testID={`bots-next-frame-${size}`} onLayout={onFrameLayout}>
          <BotSettingsSwipeSurface
            key={dot.id}
            open={Boolean(panelFor(dot))}
            enabled={Boolean(panelFor(dot)) || !room.shown}
            onOpen={swipeOpenPanel}
            onClose={closePanel}
            // Kept drawn while it slides away, after the panel is no longer asked for.
            panel={botPanel(dot, backToChat, panelFor(dot) ?? { dotId: dot.id, key: 0 })}
          >
            {chatWithPanel(dot, back, true)}
          </BotSettingsSwipeSurface>
        </View>
      );
    }
    const needsYouOpen = tab === "bots" && home?.needsYou;
    return (
      <View style={styles.root} testID={`bots-next-frame-${size}`} onLayout={onFrameLayout}>
        <WindowControlsStrip testID={PLACE_STRIP} />
        {noticeRow}
        <View style={styles.fill}>
          {needsYouOpen ? (
            <BotsHome {...homePage} needsYou={homeNeedsYou} closeNeedsYou={closeNeedsYou} />
          ) : (
            <TabBody tab={tab}>
              <PhoneHome {...homePage} tools={column.tools} />
            </TabBody>
          )}
        </View>
        {hostNotice}
        <FrameTabs hostId={hostId} loading={loading} />
      </View>
    );
  };
  // Beside the column: the routines place, Home, or the Bot's chat takes the chat's place.
  const mainPlace = () => {
    if (newChatOpen) return underWindowControls(newChatPlace);
    if (chatsOpen) return underWindowControls(chatsPlace);
    if (upkeepOpen) return underWindowControls(upkeepPlace);
    if (routinesOpen) return underWindowControls(routinesPlace);
    if (home || !dot) {
      return underWindowControls(
        <BotsHome
          {...homePage}
          onClose={dot ? closeHome : undefined}
          needsYou={home?.needsYou ? homeNeedsYou : undefined}
          closeNeedsYou={closeNeedsYou}
        />,
      );
    }
    return <View style={styles.place}>{chatWithPanel(dot)}</View>;
  };
  // The window's top-right corner belongs to whatever is drawn last in the row.
  const besideBody = () => {
    const beside = size === "wide" ? besideChat() : null;
    return (
      <View style={styles.root} testID={`bots-next-frame-${size}`} onLayout={onFrameLayout}>
        {noticeRow}
        <View style={styles.row}>
          <BotsColumn {...column} />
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
      {size === "compact" ? compactBody() : besideBody()}
      <FrameSkills
        data={data}
        botId={skillsBot}
        close={closeSkills}
        notify={setNotice}
        startChat={startChat}
      />
      <CreatingModal
        creating={creating}
        agentAddress={agentAddress}
        close={closeCreating}
        created={projectCreated}
      />
    </BotGroups>
  );
}

/** The skills sheet asked for from a Bot's panel. */
function FrameSkills({
  data,
  botId,
  close,
  notify,
  startChat,
}: {
  data: DotsData;
  botId: string | null;
  close(): void;
  notify(message: string): void;
  startChat(botId: string): void;
}) {
  const bot = data.dots.find((entry) => entry.id === botId);
  const start = useCallback(
    (id: string) => {
      close();
      startChat(id);
    },
    [close, startChat],
  );
  if (!bot) return null;
  return (
    <KnowledgePlace
      data={data}
      bot={bot}
      tab="learning"
      close={close}
      notify={notify}
      startChat={start}
    />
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
  root: {
    flex: 1,
    minHeight: 0,
    backgroundColor: botsColor(theme, "background"),
  },
  row: { flex: 1, minHeight: 0, flexDirection: "row" },
  fill: { flex: 1, minHeight: 0 },
  notice: { paddingHorizontal: theme.spacing[3], paddingTop: theme.spacing[3] },
  needsHandoffs: { flexGrow: 0, maxHeight: 360 },
  needsHandoffsContent: {
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[4],
  },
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
