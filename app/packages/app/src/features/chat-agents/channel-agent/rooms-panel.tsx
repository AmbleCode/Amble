import { useCallback, useMemo, useState } from "react";
import type { ChannelAgentConnectionStatus } from "@getpaseo/protocol/channel-agent";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useBotsData } from "@/features/agent-session/bots/sender-name";
import { useHostFeature } from "@/runtime/host-features";
import { ChannelRoomEditor, roomChoices } from "../channel-rooms";

/** Whether a connection has channels that Bots and a group conversation can be set on. */
export function useShowsChannelRooms(
  serverId: string | null,
  connection: ChannelAgentConnectionStatus,
) {
  const supported = useHostFeature(serverId, "channelRooms");
  return (
    supported &&
    connection.mode === "chat" &&
    !connection.bot &&
    connection.allowedChannelIds.length > 0
  );
}

/** Bots and group conversation for each approved channel of a General chat connection. */
export function ChannelRoomsPanel({
  serverId,
  connection,
  disabled,
}: {
  serverId: string;
  connection: ChannelAgentConnectionStatus;
  disabled: boolean;
}) {
  if (!useShowsChannelRooms(serverId, connection)) return null;
  return (
    <>
      {connection.allowedChannelIds.map((channelId) => (
        <ChannelRow
          key={channelId}
          serverId={serverId}
          connectionId={connection.connectionId}
          channelId={channelId}
          disabled={disabled}
        />
      ))}
    </>
  );
}

function ChannelRow({
  serverId,
  connectionId,
  channelId,
  disabled,
}: {
  serverId: string;
  connectionId: string;
  channelId: string;
  disabled: boolean;
}) {
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen((value) => !value), []);
  const data = useBotsData();
  const choices = useMemo(() => roomChoices(data.dots), [data.dots]);
  return (
    <>
      <SettingsRow label={`Channel ${channelId}`} hint="Group chats only">
        <Button
          variant="outline"
          size={size}
          onPress={toggle}
          accessibilityLabel={`Bots in channel ${channelId}`}
        >
          {open ? "Done" : "Bots"}
        </Button>
      </SettingsRow>
      {open ? (
        <ChannelRoomEditor
          serverId={serverId}
          surface="chat"
          connectionId={connectionId}
          channelId={channelId}
          choices={choices}
          disabled={disabled}
        />
      ) : null}
    </>
  );
}
