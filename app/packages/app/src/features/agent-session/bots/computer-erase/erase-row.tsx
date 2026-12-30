// "Erase this Bot's computer" in the Computer section of Bot settings. Shown to the owner of a host
// that offers it, for the computer the Bot runs on.
import { useCallback, useState } from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsDetailRow } from "@/components/settings";
import { useHosts } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { hostDisplayName } from "@/types/host-connection";
import { confirmDialog } from "@/utils/confirm-dialog";
import { resolveDotComputerServerId } from "../computer/resolve-computer";
import { requestBotsComputerErase } from "../host-capabilities";
import type { Dot, DotsData } from "../model";
import { styles } from "../styles";
import { eraseBotComputer } from "./model";

export function BotComputerEraseRow({
  dot,
  data,
  erase = requestBotsComputerErase,
}: {
  dot: Dot;
  data: DotsData;
  erase?: typeof requestBotsComputerErase;
}) {
  const { t } = useTranslation();
  const serverId = resolveDotComputerServerId(dot, data.chats, data.runsOn);
  const host = useHosts().find((entry) => entry.serverId === serverId);
  const offered = useSessionStore((state) => {
    const info = serverId ? state.sessions[serverId]?.serverInfo : null;
    return (
      info?.features?.botComputerErase === true &&
      info.permissions?.includes("daemon.manage") === true
    );
  });
  const [busy, setBusy] = useState<string | null>(null);
  // Kept with the Bot and computer it was about, so it never shows under another one.
  const key = `${serverId}\n${dot.id}`;
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null);
  const computer = host ? hostDisplayName(host) : (serverId ?? "");

  const press = useCallback(async () => {
    if (!serverId) return;
    const text = await eraseBotComputer(
      { serverId, dotId: dot.id, bot: dot.name, computer },
      { confirm: confirmDialog, erase, t: (name, values) => t(name, values ?? {}) },
      () => {
        setNotice(null);
        setBusy(key);
      },
    );
    setBusy(null);
    if (text) setNotice({ key, text });
  }, [serverId, dot.id, dot.name, computer, erase, t, key]);

  if (!offered) return null;
  const names = { bot: dot.name, computer };
  return (
    <SettingsCard testID="bot-computer-erase">
      <SettingsDetailRow
        label={t("botsEraseComputer.action", names)}
        hint={t(busy === key ? "botsEraseComputer.erasing" : "botsEraseComputer.hint", names)}
        onPress={() => {
          if (!busy) void press();
        }}
      />
      {notice?.key === key ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite" testID="bot-erase-notice">
          {notice.text}
        </Text>
      ) : null}
    </SettingsCard>
  );
}
