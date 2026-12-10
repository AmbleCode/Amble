// What a teammate sees: computers someone shared with them, and the chats they were given.
import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { decodeTeamComputerLink, type TeamMemberChat } from "@getpaseo/protocol/team-member";
import { SettingsAction, SettingsCard, SettingsInput, SettingsRow } from "@/components/settings";
import {
  guestPorts,
  joinSharedChat,
  savedChats,
  useOpenJoinedChat,
} from "@/features/conversations/workspace-share";
import { issueTeamProof } from "./team-proof";
import { openTeamSession, type TeamSession } from "./team-session";

const KEY = "amble.teamComputers";

async function savedLinks(): Promise<string[]> {
  try {
    const value = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]") as unknown;
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

export function TeamComputers({ userId }: { userId: string }) {
  const [links, setLinks] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [form, setForm] = useState(0);
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    void savedLinks().then(setLinks);
  }, []);

  const save = useCallback((next: string[]) => {
    setLinks(next);
    void AsyncStorage.setItem(KEY, JSON.stringify(next));
  }, []);
  const add = useCallback(() => {
    try {
      decodeTeamComputerLink(text);
    } catch {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    save([...links.filter((link) => link !== text.trim()), text.trim()]);
    setText("");
    setForm((value) => value + 1);
  }, [links, save, text]);
  const forget = useCallback(
    (link: string) => save(links.filter((item) => item !== link)),
    [links, save],
  );

  return (
    <SettingsCard testID="team-computers">
      <SettingsInput
        key={form}
        label="Computer link"
        hint="Paste the link a teammate sent you to use their shared computer."
        initialValue=""
        onChangeText={setText}
      />
      <SettingsAction
        label="Add a shared computer"
        error={invalid ? "That is not a computer link." : undefined}
        actionLabel="Add"
        onPress={add}
        disabled={!text.trim()}
      />
      {links.map((link) => (
        <SharedComputer key={link} link={link} userId={userId} forget={forget} />
      ))}
    </SettingsCard>
  );
}

function SharedComputer({
  link,
  userId,
  forget,
}: {
  link: string;
  userId: string;
  forget(link: string): void;
}) {
  const computer = decodeTeamComputerLink(link);
  const session = useRef<TeamSession | null>(null);
  const [chats, setChats] = useState<TeamMemberChat[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const openJoined = useOpenJoinedChat();

  // Opening a chat leaves this screen, which stays mounted; leaving Settings ends the access.
  useEffect(() => () => session.current?.close(), []);

  const disconnect = useCallback(() => {
    session.current?.close();
    session.current = null;
    setChats(null);
  }, []);
  const connect = useCallback(async () => {
    setBusy(true);
    setProblem(null);
    try {
      const opened = await openTeamSession({
        ports: guestPorts,
        link: decodeTeamComputerLink(link),
        prove: (context) => issueTeamProof(userId, context),
        ended: () => {
          session.current = null;
          setChats(null);
          setProblem("Your access to this computer ended.");
        },
      });
      session.current = opened;
      setChats(opened.chats);
    } catch {
      setProblem(
        "Couldn't connect. The computer may be off, or its owner has not given you access.",
      );
    } finally {
      setBusy(false);
    }
  }, [link, userId]);
  const open = useCallback(
    async (chatId: string) => {
      if (!session.current) return;
      setBusy(true);
      setProblem(null);
      try {
        const invitation = await session.current.open(chatId);
        openJoined(await joinSharedChat(guestPorts, savedChats, invitation));
      } catch {
        setProblem("Couldn't open that chat.");
      } finally {
        setBusy(false);
      }
    },
    [openJoined],
  );
  const remove = useCallback(() => {
    disconnect();
    forget(link);
  }, [disconnect, forget, link]);

  return (
    <>
      <SettingsAction
        label={computer.label || "Shared computer"}
        error={problem ?? undefined}
        actionLabel={chats ? "Disconnect" : "Connect"}
        onPress={chats ? disconnect : connect}
        disabled={busy}
      />
      {chats?.length === 0 ? <SettingsRow label="No chats have been shared with you yet." /> : null}
      {chats?.map((chat) => (
        <ChatRow key={chat.chatId} chat={chat} busy={busy} open={open} />
      ))}
      <SettingsAction label="Remove this computer" actionLabel="Remove" onPress={remove} />
    </>
  );
}

function ChatRow({
  chat,
  busy,
  open,
}: {
  chat: TeamMemberChat;
  busy: boolean;
  open(chatId: string): void;
}) {
  const press = useCallback(() => open(chat.chatId), [chat.chatId, open]);
  return (
    <SettingsAction
      label={chat.title}
      hint={`${chat.projectName} · ${chat.level === "send" ? "You can send messages" : "Read only"}`}
      actionLabel="Open"
      onPress={press}
      disabled={busy}
    />
  );
}
