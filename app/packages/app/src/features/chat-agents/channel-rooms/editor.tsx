import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import type {
  ChannelRoom,
  ChannelRoomBot,
  ChannelRoomSurface,
} from "@getpaseo/protocol/channel-rooms";
import { SettingsRow } from "@/components/settings";
import { SelectField } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import { emptyChannelRoom, roomHasBot, withRoomBot } from "./model";

const NORMAL = "";

/** Which Bots one channel answers as, and (chat apps only) whether a thread is shared. */
export function ChannelRoomEditor({
  serverId,
  surface,
  connectionId,
  channelId,
  choices,
  disabled,
}: {
  serverId: string;
  surface: ChannelRoomSurface;
  connectionId: string;
  channelId: string;
  choices: ChannelRoomBot[];
  disabled: boolean;
}) {
  const supported = useHostFeature(serverId, "channelRooms");
  const client = useHostRuntimeClient(serverId);
  const [room, setRoom] = useState<ChannelRoom | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const size = useIsCompactFormFactor() ? "md" : "sm";

  const call = useCallback(
    async (value?: ChannelRoom) => {
      if (!client) return;
      setBusy(true);
      setFailed(false);
      try {
        const result = await client.channelRoom({
          surface,
          connectionId,
          channelId,
          ...(value ? { room: value } : {}),
        });
        setRoom(result.room ?? emptyChannelRoom());
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [client, surface, connectionId, channelId],
  );
  useEffect(() => {
    setRoom(null);
    if (supported) void call();
  }, [supported, call]);
  const save = useCallback((value: ChannelRoom) => void call(value), [call]);

  if (!supported)
    return <Text style={settingsStyles.rowHint}>Update this computer to use this.</Text>;
  if (failed && !room)
    return <Text style={settingsStyles.rowHint}>Couldn&apos;t load this channel.</Text>;
  if (!room) return null;
  const locked = disabled || busy;
  // A Bot saved earlier stays listed so it can be turned off after a rename or delete.
  const listed = [
    ...choices,
    ...room.bots.filter(
      (bot) => !choices.some((c) => c.name.toLowerCase() === bot.name.toLowerCase()),
    ),
  ];
  return (
    <View testID="channel-room-editor">
      {listed.map((bot) => (
        <RoomBotRow key={bot.name} bot={bot} room={room} disabled={locked} onSave={save} />
      ))}
      <Text style={settingsStyles.rowHint}>
        Write @Name, or the name right after mentioning Amble, to ask that Bot. Only its name and
        instructions are shared, not its chats, memory or tools. Turn a Bot off and on again after
        editing it.
      </Text>
      {surface === "chat" ? (
        <RoomChatSettings room={room} size={size} disabled={locked} onSave={save} />
      ) : (
        <RoomSlackSettings room={room} disabled={locked} onSave={save} />
      )}
      {failed ? <Text style={settingsStyles.rowHint}>Couldn&apos;t save. Try again.</Text> : null}
    </View>
  );
}

function RoomBotRow({
  bot,
  room,
  disabled,
  onSave,
}: {
  bot: ChannelRoomBot;
  room: ChannelRoom;
  disabled: boolean;
  onSave: (room: ChannelRoom) => void;
}) {
  const toggle = useCallback(
    (on: boolean) => onSave(withRoomBot(room, bot, on)),
    [onSave, room, bot],
  );
  return (
    <SettingsRow label={bot.name}>
      <Switch
        value={roomHasBot(room, bot.name)}
        onValueChange={toggle}
        disabled={disabled}
        accessibilityLabel={`${bot.name} answers in this channel`}
      />
    </SettingsRow>
  );
}

function RoomSlackSettings({
  room,
  disabled,
  onSave,
}: {
  room: ChannelRoom;
  disabled: boolean;
  onSave: (room: ChannelRoom) => void;
}) {
  const change = useCallback(
    (whenNeeded: boolean) =>
      onSave({
        ...room,
        whenToSpeak: {
          mode: whenNeeded ? "when-needed" : "off",
          guidance: room.whenToSpeak?.guidance ?? "",
        },
      }),
    [onSave, room],
  );
  return (
    <SettingsRow
      label="Reply when a message needs it"
      hint="For unmentioned channel messages, a separate tool-free classifier decides whether a Bot should reply. Off by default; no reply when the classifier is unavailable or fails."
      stackOnCompact
    >
      <Switch
        value={room.whenToSpeak?.mode === "when-needed"}
        onValueChange={change}
        disabled={disabled}
        accessibilityLabel="Reply when a message needs it"
      />
    </SettingsRow>
  );
}

function RoomChatSettings({
  room,
  size,
  disabled,
  onSave,
}: {
  room: ChannelRoom;
  size: "sm" | "md";
  disabled: boolean;
  onSave: (room: ChannelRoom) => void;
}) {
  const options = useMemo(
    () => [
      { id: NORMAL, value: NORMAL, label: "Amble" },
      ...room.bots.map((bot) => ({ id: bot.name, value: bot.name, label: bot.name })),
    ],
    [room.bots],
  );
  const value = room.defaultBot ?? NORMAL;
  const selected = useMemo(() => ({ label: value === NORMAL ? "Amble" : value }), [value]);
  const changeDefault = useCallback(
    (next: string) => onSave({ ...room, defaultBot: next === NORMAL ? null : next }),
    [onSave, room],
  );
  const changeShared = useCallback(
    (shared: boolean) => onSave({ ...room, shared }),
    [onSave, room],
  );
  return (
    <>
      <SelectField
        label="When no Bot is named"
        size={size}
        value={value}
        selectedDisplay={selected}
        options={options}
        onChange={changeDefault}
        disabled={disabled}
        placeholder="Amble"
        emptyText="Add a Bot first"
      />
      <SettingsRow
        label="Group conversation"
        hint="Allowed people in a thread share one conversation and can see what it remembers from each other."
        stackOnCompact
      >
        <Switch
          value={room.shared}
          onValueChange={changeShared}
          disabled={disabled}
          accessibilityLabel="Group conversation"
        />
      </SettingsRow>
    </>
  );
}
