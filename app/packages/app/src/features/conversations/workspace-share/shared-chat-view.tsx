// A joined shared chat on the standard chat screen. It is a view in this app, not a workspace:
// it reaches the other computer through the share messages alone.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import Animated from "react-native-reanimated";
import ArrowUp from "lucide-react-native/icons/arrow-up";
import Lock from "lucide-react-native/icons/lock";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { WORKSPACE_SHARE_MAX_PROMPT_CHARS } from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { CHAT_COLUMN_RAIL_DATASET } from "@/chat-rail";
import { CompactHeader } from "@/components/headers/compact-header";
import { ScreenHeader } from "@/components/headers/screen-header";
import { ScreenTitle } from "@/components/headers/screen-title";
import { SidebarMenuToggle } from "@/components/headers/sidebar-menu-toggle";
import { MessageOuterSpacingProvider } from "@/components/message";
import { StatusIcon } from "@/components/status-icon";
import { ToolCallSheetProvider } from "@/components/tool-call-sheet";
import { Button } from "@/components/ui/button";
import { TOOLBAR_CONTROL_HEIGHT, TOOLBAR_DISC_SIZE } from "@/components/ui/control-geometry";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import {
  COMPOSER_CORNER_RADIUS,
  COMPOSER_PADDING_BOTTOM,
  COMPOSER_PADDING_HORIZONTAL,
  COMPOSER_PADDING_TOP,
} from "@/composer/input/toolbar-rails";
import {
  useAgentUserMessageExpansion,
  UserMessageExpansionContext,
} from "@/components/user-message/expansion-context";
import { FOOTER_HEIGHT, useIsCompactFormFactor } from "@/constants/layout";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";
import { useKeyboardShiftStyle } from "@/keyboard/shift";
import { SPACING } from "@/styles/theme";
import {
  ToolCallExpansionContext,
  useAgentToolCallExpansion,
} from "@/tool-calls/expansion-context";
import type { GuestChatState } from "./guest-controller";
import { GuestRow } from "./guest-items";
import { liveChats } from "./guest-ports";
import { endingSoon, formatShareTime } from "./model";
import { sharedChatStyles as shared } from "./styles";

const SEND_ERRORS: Record<string, SharedChatKey> = {
  WORKSPACE_SHARE_AGENT_BUSY: "sendWaiting",
  WORKSPACE_SHARE_RATE_LIMITED: "sendLimited",
  WORKSPACE_SHARE_GUESTS_FULL: "guestsFull",
};

const STATUS = {
  idle: "statusIdle",
  working: "statusWorking",
  waiting_for_owner: "statusWaiting",
  error: "statusError",
  unavailable: "statusUnavailable",
} as const;

/** How close to the end counts as reading the newest rows. */
const END_SLACK = 80;
/** When an unsent message gets its own warning. */
const DRAFT_WARNING_MS = 10 * 60_000;

/** Who is here, and the name this guest appears as. */
function People({ state, onRename }: { state: GuestChatState; onRename: (name: string) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(state.name);
  const edit = useCallback(() => {
    setDraft(state.name);
    setEditing(true);
  }, [state.name]);
  const save = useCallback(() => {
    onRename(draft);
    setEditing(false);
  }, [draft, onRename]);
  if (editing) {
    return (
      <View style={styles.people}>
        <FormTextInput
          initialValue={draft}
          onChangeText={setDraft}
          accessibilityLabel={t("sharedChat.yourName")}
          maxLength={40}
          autoFocus
          style={styles.nameInput}
        />
        <Button size="sm" onPress={save}>
          {t("sharedChat.saveName")}
        </Button>
      </View>
    );
  }
  return (
    <View style={styles.people}>
      {state.people.length > 0 ? (
        <Text style={shared.body} testID="shared-chat-people">
          {t("sharedChat.people", { names: state.people.join(", ") })}
        </Text>
      ) : null}
      <Text style={shared.body}>{t("sharedChat.appearAs", { name: state.name })}</Text>
      <Button size="sm" variant="ghost" onPress={edit} disabled={state.phase !== "ready"}>
        {t("sharedChat.changeName")}
      </Button>
    </View>
  );
}

const rowKey = (item: GuestItem, index: number) => {
  if (item.type === "tool") return `tool:${item.callId}`;
  return `${item.type}:${index}`;
};

const isWorkRow = (item?: GuestItem | null) =>
  item?.type === "tool" || item?.type === "reasoning" || item?.type === "todo";

/** Standard chat spacing: stacked prompts tighten, and work rows form one block. */
function guestRowGap(item: GuestItem | undefined, below: GuestItem | undefined): number {
  if (!item || !below) return 0;
  if (item.type === "user_message" && below.type === "user_message") return SPACING[1];
  if (item.type === "user_message") return SPACING[4];
  if (isWorkRow(item) && isWorkRow(below)) return 0;
  if (item.type === "assistant_message" && isWorkRow(below)) return SPACING[1];
  if (isWorkRow(item) && below.type === "assistant_message") return SPACING[1];
  return SPACING[4];
}

/** The history, following new rows while the guest is reading the end of it. */
function Messages({ shareId, items, me }: { shareId: string; items: GuestItem[]; me: string }) {
  const compact = useIsCompactFormFactor();
  const list = useRef<FlatList<GuestItem>>(null);
  const atEnd = useRef(true);
  const follow = useCallback(() => {
    if (atEnd.current) list.current?.scrollToEnd({ animated: false });
  }, []);
  const track = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    atEnd.current = contentSize.height - contentOffset.y - layoutMeasurement.height < END_SLACK;
  }, []);
  const row = useCallback(
    ({ item, index }: ListRenderItemInfo<GuestItem>) => (
      <View style={[styles.row, { paddingBottom: guestRowGap(item, items[index + 1]) }]}>
        <GuestRow item={item} me={me} id={`shared:${shareId}:${rowKey(item, index)}`} />
      </View>
    ),
    [items, me, shareId],
  );
  return (
    <FlatList
      ref={list}
      data={items}
      keyExtractor={rowKey}
      renderItem={row}
      onScroll={track}
      scrollEventThrottle={100}
      onContentSizeChange={follow}
      style={styles.messages}
      contentContainerStyle={[styles.column, compact && styles.columnCompact]}
      testID="shared-chat-messages"
    />
  );
}

const ThemedArrowUp = withUnistyles(ArrowUp);
const ThemedLock = withUnistyles(Lock);
const sendIconColor = (theme: { colors: { accentForeground: string } }) => ({
  color: theme.colors.accentForeground,
});
const foregroundColorMapping = (theme: { colors: { foreground: string } }) => ({
  color: theme.colors.foreground,
});

/** Stands in the composer's place on a view-only link, like the parent callout on a subagent. */
function ViewOnlyCallout({ state }: { state: GuestChatState }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const source = state.computerName
    ? t("sharedChat.fromComputer", { source: t("sharedChat.owner"), computer: state.computerName })
    : t("sharedChat.fromSource", { source: t("sharedChat.owner") });
  return (
    <View style={styles.viewRail} dataSet={CHAT_COLUMN_RAIL_DATASET}>
      <View
        style={[styles.callout, compact && styles.calloutCompact]}
        testID="shared-chat-view-only"
      >
        <StatusIcon statusBucket={null} size={16} backdrop="surface1">
          <ThemedLock size={16} uniProps={foregroundColorMapping} />
        </StatusIcon>
        <View style={styles.calloutText}>
          <Text style={styles.calloutTitle} numberOfLines={1} testID="shared-chat-source">
            {source}
          </Text>
          <Text style={styles.calloutSubtitle} testID="shared-chat-view-only-notice">
            {t("sharedChat.viewOnlyNotice")}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Composer({ shareId, state }: { shareId: string; state: GuestChatState }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => liveChats.draft(shareId));
  const input = useRef<EditingTextInputHandle>(null);
  const change = useCallback(
    (text: string) => {
      liveChats.setDraft(shareId, text);
      setDraft(text);
    },
    [shareId],
  );
  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text) return;
    if (await liveChats.send(shareId, text)) {
      change("");
      input.current?.reset();
    }
  }, [change, draft, shareId]);
  const disabled = state.phase !== "ready" || state.sending || !draft.trim();
  const problemKey = state.problem ? SEND_ERRORS[state.problem] : undefined;
  const ending = draft.trim().length > 0 && state.expiresAt - Date.now() <= DRAFT_WARNING_MS;
  return (
    <View style={styles.composerRail} dataSet={CHAT_COLUMN_RAIL_DATASET}>
      {state.problem ? (
        <Text style={shared.error} accessibilityRole="alert">
          {problemKey
            ? t(`sharedChat.${problemKey}`)
            : t("sharedChat.guestFailed", { code: state.problem })}
        </Text>
      ) : null}
      {ending ? (
        <Text style={shared.error} accessibilityRole="alert" testID="shared-chat-draft-ending">
          {t("sharedChat.draftEnding", { time: formatShareTime(state.expiresAt) })}
        </Text>
      ) : null}
      <View style={styles.composer}>
        <FormTextInput
          appearance="flush"
          ref={input}
          initialValue={draft}
          onChangeText={change}
          placeholder={t("sharedChat.messagePlaceholder")}
          accessibilityLabel={t("sharedChat.messagePlaceholder")}
          multiline
          maxLength={WORKSPACE_SHARE_MAX_PROMPT_CHARS}
          style={styles.input}
          testID="shared-chat-message-input"
        />
        <View style={styles.composerToolbar}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("sharedChat.send")}
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={send}
            style={[styles.send, disabled && styles.sendDisabled]}
            testID="shared-chat-send"
          >
            <ThemedArrowUp size={18} uniProps={sendIconColor} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

/** The state line under the header: like a subagent pane's subtitle, plus who is here. */
function ContextBar({
  state,
  status,
  onRename,
}: {
  state: GuestChatState;
  status: string;
  onRename: (name: string) => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <View style={styles.contextBar}>
      <View style={styles.statusRow}>
        <Text style={shared.body} testID="shared-chat-agent-status">
          {status}
        </Text>
        {endingSoon(state.expiresAt, Date.now()) ? (
          <Text style={shared.error} accessibilityRole="alert" testID="shared-chat-ending">
            {t("sharedChat.guestEnding", {
              time: formatShareTime(state.expiresAt, i18n.language),
            })}
          </Text>
        ) : null}
      </View>
      <People state={state} onRename={onRename} />
    </View>
  );
}

export function SharedChatView({ shareId, state }: { shareId: string; state: GuestChatState }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const [, setNow] = useState(() => Date.now());
  const toolExpansion = useAgentToolCallExpansion(shareId);
  const messageExpansion = useAgentUserMessageExpansion(shareId);
  const { style: keyboardStyle } = useKeyboardShiftStyle({ mode: "padding", enabled: compact });
  // The end warnings depend on the time, not only on what the other computer sends.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const rename = useCallback((name: string) => liveChats.rename(shareId, name), [shareId]);
  const leave = useCallback(() => void liveChats.leave(shareId), [shareId]);

  let status = t(`sharedChat.${STATUS[state.status]}`);
  if (state.phase === "connecting") status = t("sharedChat.joining");
  if (state.phase === "offline") status = t("sharedChat.statusOffline");
  const leaveButton = useMemo(
    () => (
      <Button size="sm" variant="ghost" onPress={leave} testID="shared-chat-leave">
        {t("sharedChat.leave")}
      </Button>
    ),
    [leave, t],
  );
  const subtitle = useMemo(
    () => <Text style={shared.body}>{state.workspaceLabel}</Text>,
    [state.workspaceLabel],
  );
  const heading = useMemo(
    () => (
      <>
        <SidebarMenuToggle />
        <ScreenTitle>{state.title}</ScreenTitle>
        <Text style={shared.body} numberOfLines={1}>
          {state.workspaceLabel}
        </Text>
      </>
    ),
    [state.title, state.workspaceLabel],
  );

  return (
    <View style={styles.screen} testID="shared-chat-view">
      {compact ? (
        <CompactHeader
          navigation="menu"
          title={state.title}
          subtitle={subtitle}
          actions={leaveButton}
        />
      ) : (
        <ScreenHeader left={heading} right={leaveButton} leftStyle={styles.headerLeft} />
      )}
      <ToolCallSheetProvider>
        <ToolCallExpansionContext.Provider value={toolExpansion}>
          <UserMessageExpansionContext.Provider value={messageExpansion}>
            <Animated.View style={[styles.body, keyboardStyle]}>
              <ContextBar state={state} status={status} onRename={rename} />
              <MessageOuterSpacingProvider disableOuterSpacing>
                <Messages shareId={shareId} items={state.items} me={state.name} />
              </MessageOuterSpacingProvider>
              <View style={styles.footer}>
                {state.viewOnly ? (
                  <ViewOnlyCallout state={state} />
                ) : (
                  <Composer key={shareId} shareId={shareId} state={state} />
                )}
              </View>
            </Animated.View>
          </UserMessageExpansionContext.Provider>
        </ToolCallExpansionContext.Provider>
      </ToolCallSheetProvider>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: { flex: 1, backgroundColor: theme.colors.surface0 },
  headerLeft: { gap: theme.spacing[2] },
  body: { flex: 1 },
  contextBar: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[1],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    gap: theme.spacing[1],
  },
  statusRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  people: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  column: {
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[4],
    flexGrow: 1,
  },
  columnCompact: {
    paddingHorizontal: theme.spacing[3],
  },
  row: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[2],
  },
  messages: { flex: 1 },
  footer: {
    width: "100%",
    alignSelf: "center",
  },
  composerRail: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    gap: theme.spacing[2],
  },
  viewRail: {
    width: "100%",
    minHeight: FOOTER_HEIGHT,
    alignItems: "center",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
  },
  callout: {
    width: "100%",
    maxWidth: theme.contentMaxWidth,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius["2xl"],
    padding: theme.spacing[3],
    paddingRight: theme.spacing[4],
  },
  calloutCompact: {
    paddingRight: theme.spacing[3],
  },
  calloutText: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[0.5],
  },
  calloutTitle: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foreground,
  },
  calloutSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  // The standard chat composer surface: one bordered card with its controls below the text.
  composer: {
    flexShrink: 1,
    gap: theme.spacing[3],
    backgroundColor: theme.colors.surface1,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    borderRadius: COMPOSER_CORNER_RADIUS,
    paddingTop: COMPOSER_PADDING_TOP,
    paddingBottom: COMPOSER_PADDING_BOTTOM,
    paddingHorizontal: COMPOSER_PADDING_HORIZONTAL,
  },
  composerToolbar: {
    minHeight: TOOLBAR_CONTROL_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
  },
  input: {
    width: "100%",
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.content,
    padding: 0,
    maxHeight: 200,
  },
  send: {
    width: TOOLBAR_DISC_SIZE,
    height: TOOLBAR_DISC_SIZE,
    borderRadius: theme.borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.accent,
  },
  sendDisabled: { opacity: 0.4 },
  nameInput: {
    flexGrow: 1,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
    color: theme.colors.foreground,
  },
}));
