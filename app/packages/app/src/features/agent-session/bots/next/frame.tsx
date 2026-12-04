// The new Bots layout (`DESIGN.md` §2): on a wide window the Bots column, the chat and the right
// pane side by side; between 600 and 1099 points the column and the chat; on a phone the tabs
// Bots, Chats and Needs you, with a Bot's chat pushed over them. Shared screens fill the places
// through `screens.ts`; the chat body itself stays Amble's composer and agent panel.
import { ArrowLeft, Bell, MessagesSquare, PanelRight } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { useWindowDimensions, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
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
import { rememberBotRunSchedule } from "../run-schedule";
import { KINDS } from "../seams/live";
import { BotTilesProvider } from "./bot-tiles";
import { HiddenBots } from "./hidden-bots";
import { botsColor } from "../kit/tokens";
import type { Dot, DotsData } from "../model";
import { useWaitingCount } from "../upstream/base/mobile/src/waiting-count";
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
/** As many Bots as one device holds. */
const BOT_LIMIT = 64;

export interface BotsFrameProps {
  data: DotsData;
  /** The host the shared screens read from, or null when none that keeps Bots is connected. */
  hostId: string | null;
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

/** One shared screen in its place, or the place's own empty state (`children`) while it has none. */
function Place({ view, children }: { view: SharedView; children: ReactNode }) {
  const Screen = SHARED_SCREENS[view];
  const location = useMemo<SharedLocation>(() => ({ view, params: {} }), [view]);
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
  /** The device holds as many Bots as it can (64). */
  atLimit: boolean;
  turnOff(): void;
  openInCurrent(): void;
  notify(message: string): void;
}

/** The Bots column: the list of Bots, with the way back to the current layout at its foot. */
function BotsColumn({
  hostId,
  full,
  atLimit,
  turnOff,
  openInCurrent,
  notify,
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
        <HiddenBots enabled={Boolean(hostId)} notify={notify} />
        <Button variant="ghost" size="sm" onPress={turnOff} testID="bots-next-turn-off">
          {t("Turn off the new layout")}
        </Button>
      </View>
    </View>
  );
}

/** The chat place: the open Bot, or what to do when none is open. */
function ChatPlace({
  dot,
  openInCurrent,
  onBack,
}: {
  dot: Dot | null;
  openInCurrent(botId?: string): void;
  onBack?: () => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => openInCurrent(dot?.id), [dot?.id, openInCurrent]);
  return (
    <View style={styles.chat} testID="bots-next-chat">
      {onBack ? (
        <View style={styles.bar}>
          <Button size="sm" variant="ghost" leftIcon={BACK} onPress={onBack}>
            {t("Back")}
          </Button>
        </View>
      ) : null}
      {dot ? (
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
      ) : (
        <EmptyState
          icon={MessagesSquare}
          title={t("Choose a Bot")}
          description={t("Its chat opens here.")}
          testID="bots-next-chat-empty"
        />
      )}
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
function FrameTabs({ hostId }: { hostId: string | null }) {
  const { t } = useTranslation();
  const waiting = useWaitingCount(Boolean(hostId));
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
function TabBody({ tab, ...column }: ColumnProps & { tab: SharedView }) {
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
    return (
      <Place view="notifications">
        <EmptyState
          icon={Bell}
          title={t("Needs you")}
          description={t("This part is not in the new layout yet.")}
          testID="bots-next-needs-you-empty"
        />
      </Place>
    );
  }
  return <BotsColumn {...column} full />;
}

function FrameBody({
  data,
  hostId,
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
    sharedNavigation.reset(stack[0]);
    if (route.kind === "open-bot") {
      setBotId(route.botId);
      setChatPushed(true);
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
  }, [stack, t]);
  // Until a Bot is chosen here, a wide window shows the one last open on this device.
  const shownId = botId ?? (size === "compact" ? null : data.selectedDotId);
  const dot = data.dots.find((row) => row.id === shownId) ?? null;
  const tab = stack[0]?.view ?? "bots";
  const toCurrent = useCallback(() => openInCurrent(), [openInCurrent]);
  const back = useCallback(() => setChatPushed(false), []);
  const showBot = useCallback((id: string) => {
    setBotId(id);
    setChatPushed(true);
  }, []);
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
    atLimit: data.dots.length >= BOT_LIMIT,
    turnOff,
    openInCurrent: toCurrent,
    notify: setNotice,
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
          <TabBody tab={tab} {...column} />
        </View>
        <FrameTabs hostId={hostId} />
        {sheet}
      </View>
    );
  }

  return (
    <View style={styles.root} testID={`bots-next-frame-${size}`}>
      {noticeRow}
      <View style={styles.row}>
        <BotsColumn {...column} full={false} />
        <ChatPlace dot={dot} openInCurrent={openInCurrent} />
        {size === "wide" ? <RightPane /> : null}
      </View>
      {sheet}
    </View>
  );
}

export function BotsFrame(props: BotsFrameProps) {
  const [notice, setNotice] = useState("");
  const edit = useCallback((id: string) => props.openInCurrent(id), [props]);
  // The menu's Open goes where a tile's own press goes: through the shared router.
  const open = useCallback(
    (id: string) => router.push({ pathname: "/bot", params: { botId: id } }),
    [],
  );
  return (
    <BotTilesProvider
      data={props.data}
      hostId={props.hostId}
      onOpen={open}
      onEdit={edit}
      notify={setNotice}
    >
      <FrameBody {...props} rosterNotice={notice} />
    </BotTilesProvider>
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
  chat: { flex: 1, minWidth: 0, minHeight: 0, backgroundColor: botsColor(theme, "background") },
  bar: {
    flexDirection: "row",
    alignItems: "center",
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
