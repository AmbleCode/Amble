import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  ScrollView,
  Text,
  View,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useRouter } from "expo-router";
import { StyleSheet } from "react-native-unistyles";
import { WORKSPACE_SHARE_MAX_PROMPT_CHARS } from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { Button } from "@/components/ui/button";
import { EditingTextInput, type EditingTextInputHandle } from "@/components/ui/text-input";
import type { SharedChatKey } from "@/i18n/resources/shared-chat";
import { settingsStyles } from "@/styles/settings";
import { createGuestChat, type GuestChatState } from "./guest-controller";
import { GuestRow } from "./guest-items";
import { guestPorts, savedChats } from "./guest-ports";
import { takePendingChat, takePendingLink } from "./intake";
import { JoinSharedChatModal } from "./join-modal";
import { endingSoon, formatShareTime } from "./model";
import type { SavedSharedChat } from "./saved-chats";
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

/**
 * Everything a guest can reach: the chats they joined by link, and one chat at a time. It uses no
 * paired computer and offers no host, agent, file or terminal navigation.
 */
export function SharedChatScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [chats, setChats] = useState<SavedSharedChat[]>([]);
  // A chat just joined in Add computer opens at once; a pasted link opens the join dialog with it.
  const [arrival] = useState(() => ({ chat: takePendingChat(), link: takePendingLink() }));
  const [selected, setSelected] = useState<SavedSharedChat | null>(arrival.chat);
  const [joinOpen, setJoinOpen] = useState(arrival.link !== null);
  const [joinLink, setJoinLink] = useState(arrival.link ?? "");

  const reload = useCallback(async () => {
    setChats(await savedChats.list().catch(() => []));
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);

  const openJoin = useCallback(() => setJoinOpen(true), []);
  const closeJoin = useCallback(() => {
    setJoinOpen(false);
    setJoinLink("");
  }, []);
  const joined = useCallback(
    (saved: SavedSharedChat) => {
      setJoinOpen(false);
      setSelected(saved);
      void reload();
    },
    [reload],
  );

  const leaveChat = useCallback(() => {
    setSelected(null);
    void reload();
  }, [reload]);
  const leave = useCallback(
    () => (router.canGoBack() ? router.back() : router.replace("/")),
    [router],
  );
  const remove = useCallback(
    async (shareId: string) => {
      await savedChats.remove(shareId);
      await reload();
    },
    [reload],
  );

  if (selected) return <GuestChatView key={selected.shareId} chat={selected} onBack={leaveChat} />;

  return (
    <ScrollView contentContainerStyle={styles.screen} testID="shared-chat-screen">
      <View style={styles.header}>
        <Text style={shared.label}>{t("sharedChat.guestTitle")}</Text>
        <Button size="sm" variant="ghost" onPress={leave}>
          {t("sharedChat.back")}
        </Button>
      </View>
      <Button onPress={openJoin} testID="shared-chat-join-open">
        {t("sharedChat.joinOption")}
      </Button>
      <JoinSharedChatModal
        visible={joinOpen}
        initialLink={joinLink}
        onClose={closeJoin}
        onJoined={joined}
      />
      {chats.length > 0 ? <Text style={shared.label}>{t("sharedChat.saved")}</Text> : null}
      {chats.map((chat) => (
        <SavedRow key={chat.shareId} chat={chat} onOpen={setSelected} onRemove={remove} />
      ))}
    </ScrollView>
  );
}

function SavedRow({
  chat,
  onOpen,
  onRemove,
}: {
  chat: SavedSharedChat;
  onOpen: (chat: SavedSharedChat) => void;
  onRemove: (shareId: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(chat), [chat, onOpen]);
  const remove = useCallback(() => void onRemove(chat.shareId), [chat.shareId, onRemove]);
  let note = chat.workspaceLabel;
  if (chat.ended === "expired") note = t("sharedChat.expiredTitle");
  if (chat.ended === "ended") note = t("sharedChat.endedTitle");
  return (
    <View style={[settingsStyles.card, shared.card]}>
      <Text style={shared.label}>{chat.title}</Text>
      <Text style={shared.body}>{note}</Text>
      <View style={shared.actions}>
        <Button size="sm" onPress={open}>
          {t("sharedChat.open")}
        </Button>
        <Button size="sm" variant="outline" onPress={remove}>
          {t("sharedChat.remove")}
        </Button>
      </View>
    </View>
  );
}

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
  return (
    <View style={styles.people}>
      {state.people.length > 0 ? (
        <Text style={shared.body} testID="shared-chat-people">
          {t("sharedChat.people", { names: state.people.join(", ") })}
        </Text>
      ) : null}
      {editing ? (
        <View style={shared.actions}>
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
      ) : (
        <View style={shared.actions}>
          <Text style={shared.body}>{t("sharedChat.appearAs", { name: state.name })}</Text>
          <Button size="sm" variant="ghost" onPress={edit} disabled={state.phase !== "ready"}>
            {t("sharedChat.changeName")}
          </Button>
        </View>
      )}
    </View>
  );
}

const rowKey = (item: GuestItem, index: number) => {
  if (item.type === "tool") return `tool:${item.callId}`;
  return `${item.type}:${index}`;
};

/** The history, following new rows while the guest is reading the end of it. */
function Messages({ items, me }: { items: GuestItem[]; me: string }) {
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
    ({ item }: ListRenderItemInfo<GuestItem>) => <GuestRow item={item} me={me} />,
    [me],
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
      contentContainerStyle={shared.content}
      testID="shared-chat-messages"
    />
  );
}

function OverCard({ expired }: { expired: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.card, shared.card]} testID="shared-chat-ended">
      <Text style={shared.label} accessibilityRole="alert">
        {t(expired ? "sharedChat.expiredTitle" : "sharedChat.endedTitle")}
      </Text>
      <Text style={shared.body}>
        {t(expired ? "sharedChat.expiredMessage" : "sharedChat.endedMessage")}
      </Text>
    </View>
  );
}

function Composer({
  state,
  onSend,
}: {
  state: GuestChatState;
  onSend: (text: string) => Promise<boolean>;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const input = useRef<EditingTextInputHandle>(null);
  const send = useCallback(async () => {
    const text = draft.trim();
    if (!text) return;
    if (await onSend(text)) {
      setDraft("");
      input.current?.reset();
    }
  }, [draft, onSend]);
  const problemKey = state.problem ? SEND_ERRORS[state.problem] : undefined;
  let status = t(`sharedChat.${STATUS[state.status]}`);
  if (state.phase === "connecting") status = t("sharedChat.joining");
  if (state.phase === "offline") status = t("sharedChat.statusOffline");
  return (
    <>
      <Text style={shared.body} testID="shared-chat-agent-status">
        {status}
      </Text>
      {state.problem ? (
        <Text style={shared.error} accessibilityRole="alert">
          {problemKey
            ? t(`sharedChat.${problemKey}`)
            : t("sharedChat.guestFailed", { code: state.problem })}
        </Text>
      ) : null}
      <EditingTextInput
        ref={input}
        onChangeText={setDraft}
        placeholder={t("sharedChat.messagePlaceholder")}
        accessibilityLabel={t("sharedChat.messagePlaceholder")}
        multiline
        maxLength={WORKSPACE_SHARE_MAX_PROMPT_CHARS}
        style={styles.input}
        testID="shared-chat-message-input"
      />
      <Button
        disabled={state.phase !== "ready" || state.sending || !draft.trim()}
        loading={state.sending}
        onPress={send}
        testID="shared-chat-send"
      >
        {t("sharedChat.send")}
      </Button>
    </>
  );
}

function GuestChatView({ chat, onBack }: { chat: SavedSharedChat; onBack: () => void }) {
  const { t } = useTranslation();
  const [state, setState] = useState<GuestChatState | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const controller = useRef<ReturnType<typeof createGuestChat> | null>(null);

  useEffect(() => {
    controller.current = createGuestChat(guestPorts, savedChats, chat, setState);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearInterval(timer);
      controller.current?.stop();
    };
  }, [chat]);

  const send = useCallback(
    async (text: string) => (await controller.current?.send(text)) ?? false,
    [],
  );
  const rename = useCallback((name: string) => controller.current?.rename(name), []);

  if (!state) return null;
  const over = state.phase === "ended" || state.phase === "expired";

  return (
    <View style={styles.chat} testID="shared-chat-view">
      <View style={styles.header}>
        <View style={styles.title}>
          <Text style={shared.label} numberOfLines={1}>
            {state.title}
          </Text>
          <Text style={shared.body} numberOfLines={1}>
            {state.workspaceLabel}
          </Text>
        </View>
        <Button size="sm" variant="ghost" onPress={onBack}>
          {t("sharedChat.back")}
        </Button>
      </View>
      {over ? (
        <OverCard expired={state.phase === "expired"} />
      ) : (
        <>
          {endingSoon(state.expiresAt, now) ? (
            <Text style={shared.error} accessibilityRole="alert" testID="shared-chat-ending">
              {t("sharedChat.guestEnding", { time: formatShareTime(state.expiresAt) })}
            </Text>
          ) : null}
          <People state={state} onRename={rename} />
          <Messages items={state.items} me={state.name} />
          <Composer state={state} onSend={send} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  screen: {
    gap: theme.spacing[4],
    padding: theme.spacing[6],
    width: "100%",
    maxWidth: 720,
    alignSelf: "center",
  },
  chat: {
    flex: 1,
    gap: theme.spacing[3],
    padding: theme.spacing[4],
    width: "100%",
    maxWidth: 820,
    alignSelf: "center",
    backgroundColor: theme.colors.surface0,
  },
  header: { flexDirection: "row", justifyContent: "space-between", gap: theme.spacing[3] },
  title: { flexShrink: 1 },
  people: { gap: theme.spacing[1] },
  messages: { flex: 1 },
  input: {
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    color: theme.colors.foreground,
    maxHeight: 160,
  },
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
