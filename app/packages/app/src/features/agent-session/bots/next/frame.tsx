// The new Bots layout (`DESIGN.md` §2): on a wide window the Bots column, the chat and the right
// pane side by side; between 600 and 1099 points the column and the chat; on a phone the tabs
// Bots, Chats and Needs you, with a Bot's chat pushed over them. Shared screens fill the places
// through `screens.ts`; the chat body itself stays Amble's composer and agent panel. Beside the
// column, Home (the message box, then Needs you) takes the chat's place while no Bot is open, and
// opens from the column's foot or a notification's link; on a phone the message box leads the Bots
// tab and Needs you is its own tab.
import { ArrowLeft, Bell, PanelRight } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useWindowDimensions, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { Theme } from "@/styles/theme";
import { generateDraftId } from "@/stores/draft-keys";
import { BotFace, EmptyState, Notice, Text } from "../kit/components";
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
import { addDot } from "../actions";
import { CreateBotSheet, type CreateBotHost, type CreateBotValues } from "../create-bot";
import { dotsRepository as repository } from "../device-store";
import { MascotChoiceProvider } from "../mascot-choice";
import { MascotStatusProvider } from "../mascot-status";
import { rememberBotRunSchedule } from "../run-schedule";
import { KINDS, readKindsAgain } from "../seams/live";
import { AnswerInChat, useNeedsYouCount, useSharedNeedsYou } from "./answer-in-chat";
import { BotTilesProvider } from "./bot-tiles";
import { HiddenBots } from "./hidden-bots";
import { BotsHome, HomeMessage } from "./home";
import { handHomeMessage } from "./home-handoff";
import { botsColor } from "../kit/tokens";
import type { Dot, DotsData } from "../model";
import {
  BOTS_COLUMN_WIDTH,
  FRAME_TABS,
  frameRoute,
  frameWidth,
  RIGHT_PANE_WIDTH,
  type FrameWidth,
} from "./frame-model";
import { SHARED_SCREENS } from "./screens";

const BACK = buttonGlyph(ArrowLeft);
const QuietSpinner = withUnistyles(LoadingSpinner, (theme: Theme) => ({
  color: botsColor(theme, "muted-foreground"),
}));
/** As many Bots as one device holds. */
const BOT_LIMIT = 64;

export interface BotsFrameProps {
  data: DotsData;
  /** The host the shared screens read from, or null when none that keeps Bots is connected. */
  hostId: string | null;
  /**
   * The host's first list of agents has not arrived yet (after a reload, say): what waits on the
   * person and which Bots are working are not known, so nothing claims either until it does.
   */
  loading?: boolean;
  /** A Bot a link opened (`/dots?specialist=`); on a phone its chat is pushed over the tabs. */
  linkedBotId: string | null;
  /** The computers New Bot can put a Bot on. */
  hosts?: readonly CreateBotHost[];
  /** Turns the preview off on this device and shows the current layout. */
  turnOff(): void;
  /** Shows the current layout for this app session, opening `botId` there. */
  openInCurrent(botId?: string): void;
}

function botName(dot: Dot, fallback: string): string {
  return dot.name.trim() || fallback;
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
  const { t } = useTranslation();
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
  hostId: string | null;
  /** The host's first list of agents has not arrived yet. */
  loading: boolean;
  /** The device holds as many Bots as it can (64). */
  atLimit: boolean;
  turnOff(): void;
  openInCurrent(): void;
  notify(message: string): void;
  /** Opens Home beside the column; on a phone the Bots tab is Home. */
  openHome?: () => void;
  /** Home's message box, which leads the Bots tab on a phone. */
  message?: ReactNode;
}

/** The Bots column: the list of Bots, with the way back to the current layout at its foot. */
function BotsColumn({
  hostId,
  loading,
  full,
  atLimit,
  turnOff,
  openInCurrent,
  notify,
  openHome,
  message,
}: ColumnProps & {
  /** On a phone the column is the whole Bots tab. */
  full: boolean;
}) {
  const { t } = useTranslation();
  return (
    <View style={full ? styles.columnFull : styles.column} testID="bots-next-column">
      {atLimit ? (
        <View style={styles.notice}>
          <Notice
            tone="info"
            message={t("Bot limit reached. Delete a bot before adding another.")}
          />
        </View>
      ) : null}
      {hostId ? null : (
        <View style={styles.notice}>
          <Notice
            tone="warning"
            message={t("Connect a computer that keeps Bots to see them here.")}
          />
        </View>
      )}
      {full && message ? <View style={styles.message}>{message}</View> : null}
      <View style={styles.fill}>
        <Place view="bots">
          <NotInPreview
            title={t("Bots")}
            openInCurrent={openInCurrent}
            testID="bots-next-list-empty"
          />
        </Place>
      </View>
      <View style={styles.footer}>
        {openHome && !full ? (
          <HomeButton hostId={hostId} loading={loading} open={openHome} />
        ) : null}
        <HiddenBots enabled={Boolean(hostId)} notify={notify} />
        <Button variant="ghost" size="sm" onPress={turnOff} testID="bots-next-turn-off">
          {t("Turn off the new layout")}
        </Button>
      </View>
    </View>
  );
}

/** Home at the column's foot, with how many things wait on the person there once that is known. */
function HomeButton({
  hostId,
  loading,
  open,
}: {
  hostId: string | null;
  loading: boolean;
  open(): void;
}) {
  const { t } = useTranslation();
  const waiting = useNeedsYouCount(Boolean(hostId) && !loading);
  const label =
    waiting > 0
      ? t("Home · {{count}} need you", { count: waiting > 99 ? "99+" : waiting })
      : t("Home");
  return (
    <Button variant="ghost" size="sm" onPress={open} testID="bots-next-open-home">
      {label}
    </Button>
  );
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
  const { t } = useTranslation();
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

/** The chat place: the Bot shown. */
function ChatPlace({
  dot,
  openInCurrent,
  onBack,
}: {
  dot: Dot;
  openInCurrent(botId?: string): void;
  onBack?: () => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => openInCurrent(dot.id), [dot.id, openInCurrent]);
  return (
    <View style={styles.chat} testID="bots-next-chat">
      {onBack ? (
        <View style={styles.bar}>
          <Button size="sm" variant="ghost" leftIcon={BACK} onPress={onBack}>
            {t("Back")}
          </Button>
        </View>
      ) : null}
      <View style={styles.chatIntro}>
        <BotFace seed={dot.id} name={botName(dot, t("Unnamed bot"))} size={64} />
        <Text variant="heading" numberOfLines={1}>
          {botName(dot, t("Unnamed bot"))}
        </Text>
        <Text tone="muted" style={styles.center}>
          {t("Chats with this Bot open in the current layout for now.")}
        </Text>
        <Button variant="outline" onPress={open} testID="bots-next-open-chat">
          {t("Open this Bot's chat")}
        </Button>
      </View>
    </View>
  );
}

/** The right pane: one thing beside the chat at a time. */
function RightPane() {
  const { t } = useTranslation();
  return (
    <View style={styles.right} testID="bots-next-right">
      <EmptyState icon={PanelRight} title={t("Nothing open beside the chat")} />
    </View>
  );
}

/** The phone's tab bar: Bots, Chats and Needs you, with how many things wait on the person. */
function FrameTabs({ hostId, loading }: { hostId: string | null; loading: boolean }) {
  const { t } = useTranslation();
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
  const { t } = useTranslation();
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

function FrameBody({
  data,
  hostId,
  loading = false,
  hosts,
  linkedBotId,
  turnOff,
  openInCurrent,
  rosterNotice,
}: BotsFrameProps & { rosterNotice: string }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const { width } = useWindowDimensions();
  const size: FrameWidth = frameWidth(width, compact);
  const { stack } = useSharedNavigation();
  const [botId, setBotId] = useState<string | null>(linkedBotId);
  const [chatPushed, setChatPushed] = useState(Boolean(linkedBotId));
  const [notice, setNotice] = useState("");
  const [creating, setCreating] = useState(false);
  /** Home beside the column, and the request its Needs you opened at; null shows the Bot. */
  const [home, setHome] = useState<{ requestId: string | null } | null>(null);
  const [createSession, setCreateSession] = useState(0);
  const queries = useQueryClient();
  const dotCount = useRef(data.dots.length);
  dotCount.current = data.dots.length;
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
  // Where a shared screen asked to go: the frame opens it in its place and keeps the tab's root.
  useEffect(() => {
    const route = frameRoute(stack);
    if (route.kind === "stay") return;
    if (route.kind === "tab") {
      sharedNavigation.reset({ view: route.view, params: {} });
      return;
    }
    if (route.kind === "needs-you") {
      // On a phone it is the Needs you tab; beside the column it takes the chat's place.
      const params: Record<string, string> = route.requestId ? { requestId: route.requestId } : {};
      if (size === "compact") {
        sharedNavigation.reset({ view: "notifications", params });
      } else {
        sharedNavigation.reset(stack.length > 1 ? stack[0] : { view: "bots", params: NO_PARAMS });
        setHome({ requestId: route.requestId });
      }
      return;
    }
    sharedNavigation.reset(stack[0]);
    if (route.kind === "open-bot") {
      setBotId(route.botId);
      setChatPushed(true);
      setHome(null);
      setNotice("");
    } else if (route.kind === "new-bot") {
      if (dotCount.current >= BOT_LIMIT) {
        setNotice(t("Bot limit reached. Delete a bot before adding another."));
      } else {
        setCreateSession((session) => session + 1);
        setCreating(true);
      }
    } else {
      setNotice(t("This part is not in the new layout yet."));
    }
  }, [size, stack, t]);
  // Until a Bot is chosen here, a wide window shows the one last open on this device.
  const shownId = botId ?? (size === "compact" ? null : data.selectedDotId);
  const dot = data.dots.find((row) => row.id === shownId) ?? null;
  const tab = stack[0]?.view ?? "bots";
  const toCurrent = useCallback(() => openInCurrent(), [openInCurrent]);
  const back = useCallback(() => setChatPushed(false), []);
  const showBot = useCallback((id: string) => {
    setBotId(id);
    setChatPushed(true);
    setHome(null);
  }, []);
  const openHome = useCallback(() => setHome({ requestId: null }), []);
  const closeHome = useCallback(() => setHome(null), []);
  // Continue on Home: the Bot's chat, with the message ready in its composer and nothing sent.
  // Until this layout has its own chat, that is the Bot's chat in the current layout.
  const continueTo = useCallback(
    (id: string, text: string) => {
      handHomeMessage(id, text);
      openInCurrent(id);
    },
    [openInCurrent],
  );
  // New bot from Home's Bot selector goes where the list's own New Bot goes.
  const newBot = useCallback(() => router.push("/new-bot"), []);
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
  const closeCreate = useCallback(() => setCreating(false), []);
  // New Bot as the current layout makes one: a device Bot with no access, then its chat.
  const createBot = useCallback(
    (initial: CreateBotValues) => {
      const id = generateDraftId();
      if (!repository.change((current) => addDot(current, id, initial))) return;
      if (initial.runSchedule) void rememberBotRunSchedule(id, initial.runSchedule);
      setCreating(false);
      showBot(id);
      void queries.invalidateQueries({ queryKey: KINDS.bots });
    },
    [showBot, queries],
  );
  const column: ColumnProps = {
    hostId,
    loading,
    atLimit: data.dots.length >= BOT_LIMIT,
    turnOff,
    openInCurrent: toCurrent,
    notify: setNotice,
    openHome,
  };
  // Mounted once New Bot is first asked for, as the sheet needs the app's sheet host.
  const sheet = createSession > 0 && (
    <CreateBotSheet
      key={createSession}
      visible={creating}
      onClose={closeCreate}
      create={createBot}
      hosts={hosts}
      spaces={data.spaces}
      defaultPolicy={data.policy}
    />
  );
  const shownNotice = notice || rosterNotice;
  const noticeRow = shownNotice ? (
    <View style={styles.notice}>
      <Notice tone="info" message={shownNotice} />
    </View>
  ) : null;

  if (size === "compact") {
    if (chatPushed && dot) {
      return (
        <View style={styles.root} testID={`bots-next-frame-${size}`}>
          <ChatPlace dot={dot} openInCurrent={openInCurrent} onBack={back} />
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
        {sheet}
      </View>
    );
  }

  return (
    <View style={styles.root} testID={`bots-next-frame-${size}`}>
      {noticeRow}
      <View style={styles.row}>
        <BotsColumn {...column} full={false} />
        {home || !dot ? (
          <BotsHome
            data={data}
            hostId={hostId}
            loading={loading}
            showBot={showBot}
            continueTo={continueTo}
            newBot={newBot}
            onClose={dot ? closeHome : undefined}
            needsYou={homeNeedsYou}
          />
        ) : (
          <ChatPlace dot={dot} openInCurrent={openInCurrent} />
        )}
        {size === "wide" ? <RightPane /> : null}
      </View>
      {sheet}
    </View>
  );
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
  const edit = useCallback((id: string) => props.openInCurrent(id), [props]);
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
  column: {
    width: BOTS_COLUMN_WIDTH,
    minHeight: 0,
    backgroundColor: botsColor(theme, "frame"),
    borderRightWidth: theme.borderWidth[1],
    borderRightColor: botsColor(theme, "border"),
  },
  columnFull: { flex: 1, minHeight: 0, backgroundColor: botsColor(theme, "frame") },
  footer: {
    alignItems: "flex-start",
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: botsColor(theme, "border"),
  },
  notice: { paddingHorizontal: theme.spacing[3], paddingTop: theme.spacing[3] },
  message: { paddingHorizontal: theme.spacing[3], paddingTop: theme.spacing[3] },
  chat: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: botsColor(theme, "border"),
  },
  chatIntro: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[3],
    paddingHorizontal: theme.spacing[8],
  },
  center: { textAlign: "center" },
  right: {
    width: RIGHT_PANE_WIDTH,
    minHeight: 0,
    borderLeftWidth: theme.borderWidth[1],
    borderLeftColor: botsColor(theme, "border"),
    backgroundColor: botsColor(theme, "background"),
  },
}));
