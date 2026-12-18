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
import { ArrowUp } from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { WORKSPACE_SHARE_MAX_PROMPT_CHARS } from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { CompactHeader } from "@/components/headers/compact-header";
import { ScreenHeader } from "@/components/headers/screen-header";
import { ScreenTitle } from "@/components/headers/screen-title";
import { SidebarMenuToggle } from "@/components/headers/sidebar-menu-toggle";
import { ToolCallSheetProvider } from "@/components/tool-call-sheet";
import { Button } from "@/components/ui/button";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import {
  useAgentUserMessageExpansion,
  UserMessageExpansionContext,
} from "@/components/user-message/expansion-context";
import { useIsCompactFormFactor } from "@/constants/layout";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";
import { useKeyboardShiftStyle } from "@/keyboard/shift";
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
        <EditingTextInput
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

/** The history, following new rows while the guest is reading the end of it. */
function Messages({ shareId, items, me }: { shareId: string; items: GuestItem[]; me: string }) {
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
      <GuestRow item={item} me={me} id={`shared:${shareId}:${rowKey(item, index)}`} />
    ),
    [me, shareId],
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
      contentContainerStyle={styles.column}
      testID="shared-chat-messages"
    />
  );
}

const ThemedArrowUp = withUnistyles(ArrowUp);
const sendIconColor = (theme: { colors: { accentForeground: string } }) => ({
  color: theme.colors.accentForeground,
});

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
    <>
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
        <EditingTextInput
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
    </>
  );
}

export function SharedChatView({ shareId, state }: { shareId: string; state: GuestChatState }) {
  const { t, i18n } = useTranslation();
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
          standalone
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
              <View style={styles.status}>
                {endingSoon(state.expiresAt, Date.now()) ? (
                  <Text style={shared.error} accessibilityRole="alert" testID="shared-chat-ending">
                    {t("sharedChat.guestEnding", {
                      time: formatShareTime(state.expiresAt, i18n.language),
                    })}
                  </Text>
                ) : null}
                <People state={state} onRename={rename} />
              </View>
              <Messages shareId={shareId} items={state.items} me={state.name} />
              <View style={styles.footer}>
                <Text style={shared.body} testID="shared-chat-agent-status">
                  {status}
                </Text>
                {state.viewOnly ? (
                  <Text style={shared.body} testID="shared-chat-view-only">
                    {t("sharedChat.viewOnlyNotice")}
                  </Text>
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
  column: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    gap: theme.spacing[2],
  },
  status: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[4],
    paddingTop: theme.spacing[2],
    gap: theme.spacing[1],
  },
  people: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  messages: { flex: 1 },
  footer: {
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    gap: theme.spacing[2],
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  input: {
    flex: 1,
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    paddingHorizontal: theme.spacing[2],
    paddingVertical: theme.spacing[2],
    maxHeight: 160,
  },
  send: {
    width: 32,
    height: 32,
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
