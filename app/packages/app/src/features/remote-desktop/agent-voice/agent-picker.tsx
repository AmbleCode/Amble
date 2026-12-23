import { useCallback, useMemo } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import { useShallow } from "zustand/shallow";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { decodeTarget, encodeTarget } from "./encoding";
import { listVoiceTargets, type VoiceAgentRef, type VoiceAgentTarget } from "./targets";

export function AgentPicker({
  target,
  onPick,
  disabled,
}: {
  target: VoiceAgentTarget | null;
  onPick(target: VoiceAgentRef): void;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const label = target
    ? target.title || t("remoteDesktopAgentVoice.untitled")
    : t("remoteDesktopAgentVoice.chooseAgent");
  return (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger
        style={styles.picker}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={t("remoteDesktopAgentVoice.talkingTo", { name: label })}
        testID="remote-desktop-agent-voice-picker"
      >
        <Text style={styles.pickerText} numberOfLines={1}>
          {label}
        </Text>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <AgentChoices selected={target} onPick={onPick} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Mounted only while the menu is open, so the full chat list is not watched otherwise. */
function AgentChoices({
  selected,
  onPick,
}: {
  selected: VoiceAgentTarget | null;
  onPick(target: VoiceAgentRef): void;
}) {
  const { t } = useTranslation();
  const encoded = useSessionStore(
    useShallow((state) => listVoiceTargets(state.sessions).map(encodeTarget)),
  );
  const targets = useMemo(() => encoded.map(decodeTarget), [encoded]);
  const hosts = useHosts();
  const severalHosts = new Set(targets.map((entry) => entry.serverId)).size > 1;
  if (targets.length === 0) {
    return <Text style={styles.empty}>{t("remoteDesktopAgentVoice.noAgents")}</Text>;
  }
  return targets.map((entry) => {
    const host = severalHosts ? hosts.find((item) => item.serverId === entry.serverId) : undefined;
    return (
      <AgentChoice
        key={`${entry.serverId}:${entry.agentId}`}
        target={entry}
        hostName={host ? hostDisplayName(host) : null}
        selected={selected?.serverId === entry.serverId && selected.agentId === entry.agentId}
        onPick={onPick}
      />
    );
  });
}

function AgentChoice({
  target,
  hostName,
  selected,
  onPick,
}: {
  target: VoiceAgentTarget;
  hostName: string | null;
  selected: boolean;
  onPick(target: VoiceAgentRef): void;
}) {
  const { t } = useTranslation();
  const select = useCallback(
    () => onPick({ serverId: target.serverId, agentId: target.agentId }),
    [onPick, target.serverId, target.agentId],
  );
  const title = target.title || t("remoteDesktopAgentVoice.untitled");
  return (
    <DropdownMenuItem selected={selected} onSelect={select}>
      {hostName ? `${title} · ${hostName}` : title}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => ({
  picker: { maxWidth: 140, minHeight: 40, justifyContent: "center" },
  pickerText: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  empty: {
    padding: theme.spacing[3],
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
