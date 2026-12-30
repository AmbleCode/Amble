import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import AlertTriangle from "lucide-react-native/icons/triangle-alert";
import Ban from "lucide-react-native/icons/ban";
import Bot from "lucide-react-native/icons/bot";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import FileText from "lucide-react-native/icons/file-text";
import Globe from "lucide-react-native/icons/globe";
import Lock from "lucide-react-native/icons/lock";
import MessageSquare from "lucide-react-native/icons/message-square";
import Monitor from "lucide-react-native/icons/monitor";
import MousePointer2 from "lucide-react-native/icons/mouse-pointer-2";
import Terminal from "lucide-react-native/icons/terminal";
import WifiOff from "lucide-react-native/icons/wifi-off";
import X from "lucide-react-native/icons/x";
import type { LucideIcon } from "lucide-react-native";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ScrollView } from "@/components/ui/scroll-view";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { BrowserPane } from "@/desktop/browser/pane";
import { useAgentBrowserView } from "../../agent-browser-preview";
import { DotMascot } from "../mascot";
import {
  computerScreenModel,
  type ComputerPaneTab,
  type ComputerScreenKind,
  type ComputerScreenModel,
} from "./computer-pane-model";
import type { ComputerActivityRow, ComputerActivityStatus } from "./computer-activity";
import { botsComputerPaneKeys as K } from "./computer-pane-keys";
import { useComputerActivity } from "./use-computer-activity";
import { scrollAgentToMessage } from "./message-scroll";
import { LivePage, useLiveBrowser, type LiveBrowserPorts } from "./live-browser";
import { computerTerminalModel } from "./computer-terminal-model";
import { useBotTerminal } from "./use-bot-terminal";
import { BotTerminalView } from "./bot-terminal-view";
import { BotCloudDesktop } from "./cloud-desktop";
import type { BotCloudDesktopPort } from "./cloud-desktop-model";
import { TeachRecorderControls } from "../teach-recorder";

export interface BotsComputerPaneProps {
  dotId: string;
  botName: string;
  /** The computer the Bot runs on (named in the offline state). */
  hostName: string;
  serverId: string;
  /** The Bot's current agent; null until a chat exists. */
  agentId: string | null;
  /** The Bot's workspace, where its terminal lives. */
  workspaceId?: string | null;
  hostOnline: boolean;
  /** Live view over the host connection; null when the host does not advertise it. */
  ports: LiveBrowserPorts | null;
  /** The Bot's tab in this computer's real Browser tab, when it has one. */
  deviceBrowser?: { browserId: string; serverId: string; workspaceId: string };
  /**
   * The Bot has a browser to show. False greys out the Screen tab and opens the Terminal tab, so a
   * Bot with only a terminal still opens the pane. Absent counts as true (older callers).
   */
  hasBrowser?: boolean;
  /**
   * The Bot's cloud desktop on this computer. `supported` is the host's `botCloudDesktop` feature;
   * the Screen tab shows the desktop (status, live preview, Open desktop) only when it is true,
   * and is available even when the Bot has no browser.
   */
  cloudDesktop?: { supported: boolean; port: BotCloudDesktopPort | null };
  compact: boolean;
  onscreen: boolean;
  focused: boolean;
  /** Controlled Screen/Terminal choice; absent keeps the pane's own choice. */
  tab?: ComputerPaneTab;
  onTabChange?(tab: ComputerPaneTab): void;
  /** The terminal to show when the workspace has it; absent uses the newest Bot terminal. */
  preferredTerminalId?: string | null;
  onClose?(): void;
  /** Opens the Bot settings sidebar at its Computer section, where browser access is granted. */
  onOpenSettings?(): void;
  /** Grants the Bot browser access for this chat straight from the pane (owner-checked on the host). */
  onAllowBrowser?(drivenBrowserId?: string): Promise<unknown>;
  /** True while this person holds control, so the host panel can widen the column to browser size. */
  onControlChange?(heldByYou: boolean): void;
}

const ACTIVITY_PREVIEW = 5;

const TAB_SCREEN: ComputerPaneTab = "screen";

/** Presentation of the Bot's computer: Screen and Terminal tabs over the existing live view. */
export function BotsComputerPane(props: BotsComputerPaneProps) {
  // Owner direction (2026-11-20): no Computer panel on phones for now, only the Activity.
  return props.compact ? <ActivityOnlyPane {...props} /> : <ComputerPaneFull {...props} />;
}

function ActivityOnlyPane(props: BotsComputerPaneProps) {
  const { t } = useTranslation();
  const activity = useComputerActivity(props.serverId, props.agentId);
  return (
    <View style={styles.pane} testID="bot-computer-pane-activity-only">
      <View style={styles.header}>
        <Text style={styles.heading} accessibilityRole="header" numberOfLines={1}>
          {t(K.activity.title)}
        </Text>
        {props.onClose && (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={X}
            accessibilityLabel={t(K.close)}
            onPress={props.onClose}
            testID="bot-conversation-browser-close"
          />
        )}
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <ActivitySection
          rows={activity}
          noChat={props.agentId === null}
          serverId={props.serverId}
          agentId={props.agentId}
          bare
        />
      </ScrollView>
    </View>
  );
}

function ComputerPaneFull(props: BotsComputerPaneProps) {
  const { t } = useTranslation();
  // The Screen tab has something to show when the Bot has a browser or a cloud desktop.
  const hasScreen = props.hasBrowser !== false || props.cloudDesktop?.supported === true;
  const [chosenTab, setChosenTab] = useState<ComputerPaneTab>(hasScreen ? TAB_SCREEN : "terminal");
  // Without either the Screen tab is unavailable, whatever was chosen before it closed.
  const tab: ComputerPaneTab = hasScreen ? (props.tab ?? chosenTab) : "terminal";
  const onTabChange = props.onTabChange;
  const setTab = useCallback(
    (next: ComputerPaneTab) => {
      setChosenTab(next);
      onTabChange?.(next);
    },
    [onTabChange],
  );
  const options = useMemo<SegmentedControlOption<ComputerPaneTab>[]>(
    () => [
      {
        value: "screen",
        label: t(K.tabScreen),
        disabled: !hasScreen,
        tooltip: hasScreen ? undefined : t(K.noBrowserTooltip),
        testID: "bot-computer-pane-tab-screen",
      },
      { value: "terminal", label: t(K.tabTerminal), testID: "bot-computer-pane-tab-terminal" },
    ],
    [t, hasScreen],
  );
  return (
    <View style={styles.pane} testID="bot-computer-pane">
      <View style={styles.header}>
        <Text style={styles.heading} accessibilityRole="header" numberOfLines={1}>
          {t(K.title)}
        </Text>
        {props.onClose && (
          <Button
            size="sm"
            variant="ghost"
            leftIcon={X}
            accessibilityLabel={t(K.close)}
            onPress={props.onClose}
            testID="bot-conversation-browser-close"
          />
        )}
      </View>
      <View style={styles.tabs}>
        <SegmentedControl
          options={options}
          value={tab}
          onValueChange={setTab}
          size="sm"
          variant="grouped"
        />
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        {tab === "screen" ? <ScreenTab {...props} /> : <TerminalTab {...props} />}
      </ScrollView>
    </View>
  );
}

function ScreenTab(props: BotsComputerPaneProps) {
  const activity = useComputerActivity(props.serverId, props.agentId);
  const hasChat = props.agentId !== null;
  // Hidden and offline panes stop polling: the live controller is mounted only while it can work.
  const live = hasChat && props.hostOnline && props.ports !== null;
  const desktop = props.cloudDesktop;
  // A Bot with only a cloud desktop has no browser screen to describe; its desktop is the screen.
  const showBrowser = props.hasBrowser !== false || !desktop?.supported;
  let browser = null;
  if (showBrowser) {
    browser =
      live && props.ports ? (
        <LiveScreen {...props} ports={props.ports} />
      ) : (
        <StaticScreen {...props} hasChat={hasChat} />
      );
  }
  return (
    <View style={styles.section}>
      {browser}
      {desktop?.supported && (
        <BotCloudDesktop
          key={`${props.serverId}:${props.dotId}`}
          supported
          online={props.hostOnline}
          active={props.onscreen}
          port={desktop.port}
        />
      )}
      <ActivitySection
        rows={activity}
        noChat={!hasChat}
        serverId={props.serverId}
        agentId={props.agentId}
      />
    </View>
  );
}

function BotChip({ dotId, name }: { dotId: string; name: string }) {
  const { t } = useTranslation();
  return (
    <View
      style={styles.chip}
      accessible
      accessibilityLabel={t(K.chip, { name })}
      testID="bot-computer-pane-chip"
    >
      <DotMascot identity={dotId} size={20} />
      <Text style={styles.chipName} numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

/**
 * Null while the browser grant holds. Without one, what can still be watched: the tab the agent is
 * driving (ADR-0362), which needs no grant, adds none and never offers control.
 */
function useGrantlessWatch(props: BotsComputerPaneProps, noGrant: boolean) {
  const view = useAgentBrowserView(props.serverId, props.agentId ?? "", noGrant && props.onscreen);
  if (!noGrant) return null;
  let watched: "frame" | "paused" | null = null;
  if (view?.paused === "secret") watched = "paused";
  else if (view?.frame) watched = "frame";
  return { watched, frame: view?.frame ?? null, browserId: view?.browserId };
}

/** The live controller: one state machine shared with the transcript card. */
function LiveScreen(props: BotsComputerPaneProps & { ports: LiveBrowserPorts }) {
  const localWebview = props.deviceBrowser !== undefined;
  const live = useLiveBrowser({
    ports: props.ports,
    onscreen: props.onscreen,
    focused: props.focused,
    embedded: localWebview,
  });
  const grantless = useGrantlessWatch(props, live.frameErrorCode === "BOT_LIVE_REVOKED");
  const model = computerScreenModel({
    hasChat: true,
    hostOnline: true,
    supported: true,
    result: live.result,
    errorCode: live.errorCode,
    failed: live.error !== null,
    busyAction: live.busyAction,
    paused: live.paused,
    localWebview,
    noGrant: grantless !== null,
    watched: grantless?.watched ?? null,
  });
  const [allowing, setAllowing] = useState(false);
  const [allowFailure, setAllowFailure] = useState<string | null>(null);
  const { onAllowBrowser } = props;
  const drivenBrowserId = grantless?.browserId;
  const refreshLive = live.refresh;
  const onAllow = useMemo(
    () =>
      onAllowBrowser
        ? () => {
            setAllowing(true);
            setAllowFailure(null);
            onAllowBrowser(drivenBrowserId)
              .catch((error: unknown) =>
                setAllowFailure(error instanceof Error ? error.message : ""),
              )
              .finally(() => {
                setAllowing(false);
                refreshLive();
              });
          }
        : undefined,
    [onAllowBrowser, drivenBrowserId, refreshLive],
  );
  const onAction = model.action === "release" ? live.onRelease : live.onTake;
  const handler = model.action === "check" ? live.onCheck : onAction;
  const heldByYou = live.result?.heldByYou === true;
  const otherBrowser = live.frameErrorCode === "BOT_LIVE_OTHER_WORKSPACE";
  const { t } = useTranslation();
  let viewError: string | null = null;
  if (otherBrowser) viewError = t("The Bot is using a browser this view cannot show.");
  else if (live.result) viewError = live.error;
  if (grantless && allowFailure !== null)
    viewError =
      allowFailure === "BOT_COMPUTER_SOURCE_UNAVAILABLE"
        ? t(K.allowError.tabClosed)
        : t(K.allowError.failed, { code: allowFailure });
  const recorder = props.ports.recorder;
  const recorderControls = useMemo(
    () => (
      <TeachRecorderControls
        dotId={props.dotId}
        recorder={recorder}
        result={live.result}
        refresh={live.refresh}
      />
    ),
    [props.dotId, recorder, live.result, live.refresh],
  );
  const { onControlChange } = props;
  useEffect(() => {
    onControlChange?.(heldByYou);
    return () => onControlChange?.(false);
  }, [heldByYou, onControlChange]);
  return (
    <ScreenView
      dotId={props.dotId}
      botName={props.botName}
      model={model}
      onAction={otherBrowser ? noop : handler}
      onRetry={live.refresh}
      onOpenSettings={props.onOpenSettings}
      onAllow={onAllow}
      allowing={allowing}
      hostName={props.hostName}
      reconnecting={live.reconnecting}
      takeoverOff={live.result?.takeoverOff === true}
      error={viewError}
      footerExtra={recorderControls}
    >
      <ScreenSurface
        model={model}
        compact={props.compact}
        deviceBrowser={otherBrowser ? undefined : props.deviceBrowser}
        focused={props.focused}
        frame={grantless ? grantless.frame : live.frame}
        paused={grantless ? grantless.watched === "paused" : live.paused}
        unavailable={live.unavailable}
        inputEnabled={!grantless && (live.model?.inputEnabled ?? false)}
        send={live.send}
      />
    </ScreenView>
  );
}

/** No chat, host offline or no live service: a state, never an empty box. */
function StaticScreen(props: BotsComputerPaneProps & { hasChat: boolean }) {
  const model = computerScreenModel({
    hasChat: props.hasChat,
    hostOnline: props.hostOnline,
    supported: props.ports !== null,
    result: null,
    errorCode: null,
    failed: false,
    busyAction: null,
    paused: false,
    localWebview: props.deviceBrowser !== undefined,
  });
  return (
    <ScreenView
      dotId={props.dotId}
      botName={props.botName}
      model={model}
      onAction={noop}
      onRetry={noop}
      onOpenSettings={props.onOpenSettings}
      hostName={props.hostName}
      reconnecting={false}
      error={null}
    >
      <ScreenSurface
        model={model}
        compact={props.compact}
        deviceBrowser={props.hostOnline ? props.deviceBrowser : undefined}
        focused={props.focused}
        frame={null}
        paused={false}
        unavailable={false}
        inputEnabled={false}
        send={noop}
      />
    </ScreenView>
  );
}

function noop() {}

const KIND_ICON: Partial<Record<ComputerScreenKind, LucideIcon>> = {
  no_chat: MessageSquare,
  no_terminal: Terminal,
  offline: WifiOff,
  unsupported: Monitor,
  denied: Lock,
  no_grant: Lock,
  failed: AlertTriangle,
  bot_has_control: Bot,
  help: CircleAlert,
  you_have_control: MousePointer2,
  other_has_control: MousePointer2,
  recovery: AlertTriangle,
  interrupted: Ban,
};
const PENDING_KINDS = new Set<ComputerScreenKind>(["loading", "transitioning", "handing_back"]);

const MutedSpinner = withUnistyles(LoadingSpinner, (theme) => ({
  color: theme.colors.foregroundMuted,
}));

const StatusIcon = withUnistyles(
  ({ icon: Icon, color, size }: { icon: LucideIcon; color?: string; size?: number }) => (
    <Icon color={color} size={size} />
  ),
  (theme) => ({ color: theme.colors.foregroundMuted, size: theme.iconSize.md }),
);

/** Nothing sits on the page while the person is using it. */
function StageChip({
  dotId,
  name,
  kind,
}: {
  dotId: string;
  name: string;
  kind: ComputerScreenKind;
}) {
  if (kind === "you_have_control") return null;
  return (
    <View style={styles.chipOverlay} pointerEvents="none">
      <BotChip dotId={dotId} name={name} />
    </View>
  );
}

/** Says take-over is off here, unless the status detail already does. */
function TakeoverOffLine({ off, model }: { off?: boolean; model: ComputerScreenModel }) {
  const { t } = useTranslation();
  if (!off || (model.detail === K.detail.takeoverOff && !model.reason)) return null;
  return <Text style={styles.detail}>{t(K.detail.takeoverOff)}</Text>;
}

function ScreenView({
  dotId,
  botName,
  model,
  onAction,
  onRetry,
  onOpenSettings,
  onAllow,
  allowing = false,
  hostName,
  reconnecting,
  takeoverOff,
  error,
  footerExtra,
  children,
}: {
  dotId: string;
  botName: string;
  model: ComputerScreenModel;
  onAction(): void;
  onRetry(): void;
  onOpenSettings?(): void;
  /** Offered only when the Bot has no browser access: grants it here instead of in settings. */
  onAllow?(): void;
  allowing?: boolean;
  hostName: string;
  reconnecting: boolean;
  takeoverOff?: boolean;
  error: string | null;
  /** Teach-by-recording controls (ADR-0182); renders nothing unless this person holds control. */
  footerExtra?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const Icon = KIND_ICON[model.kind];
  const pending = PENDING_KINDS.has(model.kind);
  const hasSurface = model.surface !== "none";
  const status = t(model.status) + (reconnecting ? ` · ${t(K.reconnecting)}` : "");
  let detail: string | null = null;
  if (model.kind === "help" && model.reason) detail = model.reason;
  else if (model.detail) detail = t(model.detail, { name: hostName });
  return (
    <View style={styles.section} testID="bot-live-browser">
      <View style={styles.screenCard}>
        {hasSurface ? (
          <View style={styles.stage}>
            {children}
            <StageChip dotId={dotId} name={botName} kind={model.kind} />
          </View>
        ) : (
          <View style={styles.chipRow}>
            <BotChip dotId={dotId} name={botName} />
          </View>
        )}
        <View style={styles.footer}>
          <View style={styles.statusRow}>
            <View style={styles.statusIcon}>
              {pending ? <MutedSpinner size="small" /> : Icon && <StatusIcon icon={Icon} />}
            </View>
            <View style={styles.statusText} accessibilityLiveRegion="polite">
              <Text style={styles.status} testID="bot-computer-pane-status">
                {status}
              </Text>
              {!!detail && <Text style={styles.detail}>{detail}</Text>}
              <TakeoverOffLine off={takeoverOff} model={model} />
            </View>
          </View>
          <View style={styles.actions}>
            {onAllow && model.kind === "no_grant" && (
              <Button
                size="sm"
                variant="default"
                loading={allowing}
                disabled={allowing}
                onPress={onAllow}
                testID="bot-computer-pane-allow"
              >
                {t(K.action.allow)}
              </Button>
            )}
            {onOpenSettings && !model.hideSettings && (
              <Button
                size="sm"
                variant={model.offerSettings && !onAllow ? "default" : "outline"}
                onPress={onOpenSettings}
                testID="bot-computer-pane-settings"
              >
                {t(K.action.settings)}
              </Button>
            )}
            {model.offerRetry && (
              <Button size="sm" variant="outline" onPress={onRetry}>
                {t(K.action.retry)}
              </Button>
            )}
            {model.action && model.actionLabel && (
              <Button
                size="sm"
                variant="default"
                disabled={model.actionDisabled}
                loading={model.actionPending}
                onPress={onAction}
                testID="bot-computer-pane-action"
              >
                {t(model.actionLabel)}
              </Button>
            )}
          </View>
          {footerExtra}
        </View>
      </View>
      {!!error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
    </View>
  );
}

function ScreenSurface({
  model,
  compact,
  deviceBrowser,
  focused,
  frame,
  paused,
  unavailable,
  inputEnabled,
  send,
}: {
  model: ComputerScreenModel;
  compact: boolean;
  deviceBrowser?: { browserId: string; serverId: string; workspaceId: string };
  focused: boolean;
  frame: Parameters<typeof LivePage>[0]["frame"];
  paused: boolean;
  unavailable: boolean;
  inputEnabled: boolean;
  send: Parameters<typeof LivePage>[0]["send"];
}) {
  if (model.surface === "none") return null;
  if (model.surface === "webview" && deviceBrowser) {
    return (
      <View
        style={compact ? styles.webviewCompact : styles.webview}
        testID="bot-computer-pane-webview"
      >
        <BrowserPane
          browserId={deviceBrowser.browserId}
          serverId={deviceBrowser.serverId}
          workspaceId={deviceBrowser.workspaceId}
          cwd={null}
          fitToPane
          isInteractive={focused}
        />
      </View>
    );
  }
  return (
    <LivePage
      frame={model.surface === "paused" ? null : frame}
      paused={paused}
      unavailable={unavailable}
      inputEnabled={inputEnabled}
      compact={compact}
      send={send}
    />
  );
}

const ACTIVITY_ICON = { browser: Globe, command: Terminal, file: FileText } as const;
const ACTIVITY_STATUS: Record<ComputerActivityStatus, string> = K.activity.state;

function ActivitySection({
  rows,
  noChat,
  serverId,
  agentId,
  bare = false,
}: {
  rows: readonly ComputerActivityRow[];
  noChat: boolean;
  serverId: string;
  agentId: string | null;
  bare?: boolean;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const toggle = useCallback(() => setExpanded((value) => !value), []);
  const visible = expanded ? rows : rows.slice(0, ACTIVITY_PREVIEW);
  return (
    <View style={bare ? styles.activityBare : styles.activity} testID="bot-computer-pane-activity">
      {!bare && (
        <Text style={styles.sectionLabel} accessibilityRole="header">
          {t(K.activity.title)}
        </Text>
      )}
      {rows.length === 0 ? (
        <Text style={styles.detail} testID="bot-computer-pane-activity-empty">
          {t(noChat ? K.activity.emptyNoChat : K.activity.empty)}
        </Text>
      ) : (
        <View style={styles.list} role="list">
          {visible.map((row) => (
            <ActivityRow key={row.id} row={row} serverId={serverId} agentId={agentId} />
          ))}
        </View>
      )}
      {rows.length > ACTIVITY_PREVIEW && (
        <View style={styles.actions}>
          <Button
            size="sm"
            variant="ghost"
            onPress={toggle}
            testID="bot-computer-pane-activity-more"
          >
            {expanded ? t(K.activity.showFewer) : t(K.activity.showAll, { count: rows.length })}
          </Button>
        </View>
      )}
    </View>
  );
}

const ActivityIcon = withUnistyles(
  ({ kind, color, size }: { kind: ComputerActivityRow["kind"]; color?: string; size?: number }) => {
    const Icon = ACTIVITY_ICON[kind];
    return <Icon color={color} size={size} />;
  },
  (theme) => ({ color: theme.colors.foregroundMuted, size: theme.iconSize.md }),
);

function ActivityRow({
  row,
  serverId,
  agentId,
}: {
  row: ComputerActivityRow;
  serverId: string;
  agentId: string | null;
}) {
  const { t } = useTranslation();
  // The row is the conversation's tool call; pressing it scrolls the chat to that message.
  const openMessage = useCallback(() => {
    if (agentId) scrollAgentToMessage(serverId, agentId, row.id);
  }, [agentId, serverId, row.id]);
  const status =
    row.exitCode !== null && row.status !== "running"
      ? t(K.activity.exit, { code: row.exitCode })
      : t(ACTIVITY_STATUS[row.status]);
  const time = row.at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return (
    <Pressable
      style={styles.row}
      role="listitem"
      accessibilityRole="button"
      accessibilityLabel={`${t(row.label)}${row.target ? `, ${row.target}` : ""}, ${status}, ${time}`}
      onPress={openMessage}
      testID="bot-computer-pane-activity-row"
    >
      <View style={styles.rowIcon}>
        <ActivityIcon kind={row.kind} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {t(row.label)}
        </Text>
        {!!row.target && (
          // A command is shown whole (wrapped): a command with its middle cut out hides what ran.
          // Other targets stay on one line.
          <Text style={styles.rowTarget} numberOfLines={row.kind === "command" ? undefined : 1}>
            {row.target}
          </Text>
        )}
      </View>
      <View style={styles.rowMeta}>
        <Text style={styles.rowStatus}>{status}</Text>
        <Text style={styles.rowTime}>{time}</Text>
      </View>
    </Pressable>
  );
}

/**
 * The Bot's terminal in the app's own renderer, with the same wheel as the screen (one hold for the
 * whole computer). It is watch-only until this person takes control; while they hold
 * it the host refuses the Bot's terminal input and browser actions.
 */
function TerminalTab(props: BotsComputerPaneProps) {
  const activity = useComputerActivity(props.serverId, props.agentId);
  const hasChat = props.agentId !== null;
  const live = hasChat && props.hostOnline && props.ports !== null;
  return (
    <View style={styles.section} testID="bot-computer-pane-terminal">
      {live && props.ports ? (
        <LiveTerminalCard {...props} ports={props.ports} />
      ) : (
        <TerminalCard {...props} control={null} />
      )}
      <ActivitySection
        rows={activity}
        noChat={!hasChat}
        serverId={props.serverId}
        agentId={props.agentId}
      />
    </View>
  );
}

function LiveTerminalCard(props: BotsComputerPaneProps & { ports: LiveBrowserPorts }) {
  // Only the control state is read here: no screenshots are pulled and no frame stream is opened.
  const live = useLiveBrowser({
    ports: props.ports,
    onscreen: props.onscreen,
    focused: props.focused,
    embedded: true,
    watchScreen: false,
  });
  return <TerminalCard {...props} control={live} />;
}

type LiveControl = ReturnType<typeof useLiveBrowser>;
type TerminalControl = Pick<
  LiveControl,
  "result" | "errorCode" | "error" | "busyAction" | "reconnecting"
> & {
  onTake(): unknown;
  onRelease(): unknown;
  onCheck(): unknown;
  refresh(): unknown;
};

/** No control service (host offline, no chat or no live view): nothing to read and nothing to do. */
const NO_CONTROL: TerminalControl = {
  result: null,
  errorCode: null,
  error: null,
  busyAction: null,
  reconnecting: false,
  onTake: noop,
  onRelease: noop,
  onCheck: noop,
  refresh: noop,
};

const ACTION_OF = { take: "onTake", release: "onRelease", check: "onCheck" } as const;

function TerminalCard(props: BotsComputerPaneProps & { control: TerminalControl | null }) {
  const { t } = useTranslation();
  const control = props.control ?? NO_CONTROL;
  const hasChat = props.agentId !== null;
  const terminal = useBotTerminal({
    serverId: props.serverId,
    workspaceId: props.workspaceId ?? null,
    enabled: hasChat && props.hostOnline,
    preferredTerminalId: props.preferredTerminalId,
  });
  const model = computerTerminalModel({
    hasChat,
    hostOnline: props.hostOnline,
    supported: props.ports !== null,
    result: control.result,
    errorCode: control.errorCode,
    failed: control.error !== null,
    busyAction: control.busyAction,
    list: terminal.list,
    terminalId: terminal.terminalId,
  });
  const onAction = model.action ? control[ACTION_OF[model.action]] : noop;
  const onRetry =
    model.kind === "failed" && terminal.list === "failed" ? terminal.retry : control.refresh;
  return (
    <ScreenView
      dotId={props.dotId}
      botName={props.botName}
      model={model}
      onAction={onAction}
      onRetry={onRetry}
      onOpenSettings={props.onOpenSettings}
      hostName={props.hostName}
      reconnecting={control.reconnecting}
      error={control.result ? control.error : null}
    >
      {model.surface === "terminal" && terminal.terminalId && terminal.workspaceDirectory ? (
        <BotTerminalView
          serverId={props.serverId}
          workspaceDirectory={terminal.workspaceDirectory}
          terminalId={terminal.terminalId}
          typing={model.typing}
          focused={props.focused}
          label={t(K.terminal.label)}
        />
      ) : null}
    </ScreenView>
  );
}

const styles = StyleSheet.create((theme) => ({
  pane: { flex: 1, minHeight: 0, minWidth: 0 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  heading: {
    flex: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  tabs: { paddingHorizontal: theme.spacing[3], paddingBottom: theme.spacing[2] },
  scroll: { flex: 1, minHeight: 0 },
  scrollContent: { padding: theme.spacing[3], paddingTop: theme.spacing[1] },
  section: { gap: theme.spacing[3] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    maxWidth: "100%",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface1,
  },
  chipName: {
    flexShrink: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
  screenCard: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  stage: { position: "relative", backgroundColor: theme.colors.surface0 },
  chipOverlay: {
    position: "absolute",
    right: theme.spacing[2],
    bottom: theme.spacing[2],
    maxWidth: "70%",
  },
  chipRow: { padding: theme.spacing[3], paddingBottom: 0 },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  statusRow: {
    flex: 1,
    flexBasis: 160,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
  },
  statusIcon: {
    width: theme.iconSize.lg,
    height: theme.iconSize.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  statusText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  status: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  detail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  webview: { height: 420, overflow: "hidden" },
  webviewCompact: { height: 260, overflow: "hidden" },
  activity: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderColor: theme.colors.border,
  },
  activityBare: { gap: theme.spacing[2] },
  sectionLabel: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  list: { gap: theme.spacing[1] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: 44,
    paddingVertical: theme.spacing[1],
  },
  rowIcon: { width: theme.iconSize.lg, alignItems: "center" },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  rowTarget: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  rowMeta: { alignItems: "flex-end" },
  rowStatus: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  rowTime: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
