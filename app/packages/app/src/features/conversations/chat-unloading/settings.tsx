import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsRow, SettingsSelect } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

interface UnloadPatch {
  autoUnloadHiddenChats?: boolean;
  hiddenChatUnloadGraceMinutes?: number;
  unloadChatsUnderMemoryPressure?: boolean;
  idleChatUnloadAfterMinutes?: number;
}

/** Off, then the offered waits; a saved custom value stays selectable. */
export const IDLE_UNLOAD_CHOICES = [0, 2, 5, 10] as const;

export function ChatUnloadingSettings({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const disabled = !connected || !owner || saving;
  const save = useCallback(
    async (patch: UnloadPatch) => {
      if (!connected || !owner || pending.current) return;
      pending.current = true;
      setSaving(true);
      setError(undefined);
      try {
        const saved = await patchConfig({ ...patch });
        if (
          !saved ||
          Object.entries(patch).some(([key, value]) => saved[key as keyof UnloadPatch] !== value)
        )
          throw new Error("CHAT_UNLOAD_SETTING_FAILED");
      } catch {
        setError(
          "Could not save. Reconnect to this computer and try again. (CHAT_UNLOAD_SETTING_FAILED)",
        );
      } finally {
        pending.current = false;
        setSaving(false);
      }
    },
    [connected, owner, patchConfig],
  );
  const changeHidden = useCallback(
    (value: boolean) => void save({ autoUnloadHiddenChats: value }),
    [save],
  );
  const changeGrace = useCallback(
    (value: string) => void save({ hiddenChatUnloadGraceMinutes: Number(value) }),
    [save],
  );
  const changePressure = useCallback(
    (value: boolean) => void save({ unloadChatsUnderMemoryPressure: value }),
    [save],
  );
  const changeIdle = useCallback(
    (value: string) => void save({ idleChatUnloadAfterMinutes: Number(value) }),
    [save],
  );
  const idleMinutes = config?.idleChatUnloadAfterMinutes;
  const idleOptions = useMemo(
    () =>
      [
        ...new Set<number>([
          ...IDLE_UNLOAD_CHOICES,
          ...(idleMinutes === undefined ? [] : [idleMinutes]),
        ]),
      ]
        .sort((a, b) => a - b)
        .map((value) => ({
          value: String(value),
          label:
            value === 0 ? t("idleChatUnload.off") : t("idleChatUnload.minutes", { count: value }),
        })),
    [idleMinutes, t],
  );
  const minutes = config?.hiddenChatUnloadGraceMinutes ?? 10;
  const options = useMemo(
    () =>
      [...new Set([1, 5, 10, 15, 30, 60, 120, minutes])]
        .sort((a, b) => a - b)
        .map((value) => ({
          value: String(value),
          label: `${value} ${value === 1 ? "minute" : "minutes"}`,
        })),
    [minutes],
  );
  let hint = "Free memory on this computer. Saved chats resume on the next prompt.";
  if (!connected) hint = "Connect to this computer to change its settings.";
  else if (!owner) hint = "Full Access is required to change this computer's settings.";
  else if (saving) hint = "Saving...";
  const idleRow =
    typeof idleMinutes === "number" ? (
      <SettingsSelect
        label={t("idleChatUnload.title")}
        hint={t("idleChatUnload.hint")}
        error={error}
        value={String(idleMinutes)}
        options={idleOptions}
        onValueChange={changeIdle}
        disabled={disabled}
        testID="idleChatUnloadAfterMinutes-setting"
      />
    ) : null;
  if (
    typeof config?.autoUnloadHiddenChats !== "boolean" ||
    typeof config.hiddenChatUnloadGraceMinutes !== "number" ||
    typeof config.unloadChatsUnderMemoryPressure !== "boolean"
  )
    return idleRow;
  return (
    <>
      {idleRow}
      <SettingsRow
        label="Unload finished hidden chats automatically"
        hint={hint}
        error={idleRow ? undefined : error}
        testID="autoUnloadHiddenChats-setting"
      >
        <Switch
          value={config.autoUnloadHiddenChats}
          disabled={disabled}
          onValueChange={changeHidden}
          accessibilityLabel="Unload finished hidden chats automatically"
        />
      </SettingsRow>
      <SettingsSelect
        label="Idle minutes before unloading"
        value={String(minutes)}
        options={options}
        onValueChange={changeGrace}
        disabled={disabled}
        testID="hiddenChatUnloadGraceMinutes-setting"
      />
      <SettingsRow
        label="Also unload idle chats under memory pressure"
        hint="Includes visible chats after the same idle period. Running work and pending input stay loaded."
        testID="unloadChatsUnderMemoryPressure-setting"
      >
        <Switch
          value={config.unloadChatsUnderMemoryPressure}
          disabled={disabled}
          onValueChange={changePressure}
          accessibilityLabel="Also unload idle chats under memory pressure"
        />
      </SettingsRow>
    </>
  );
}
