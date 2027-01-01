import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Switch } from "@/components/ui/switch";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { ChatUnloadingSettings } from "@/features/conversations/chat-unloading";
import { AutoCompactSettingRow } from "@/features/conversations/chat-recap/settings";

type Setting =
  | "autoContextHandoff"
  | "autoArchiveFinishedSubagents"
  | "cleanUpAgentScratchFiles"
  | "loadOnlyVisibleChats"
  | "chordsBotsOnOwnComputer";
const settings = {
  autoContextHandoff: {
    translated: true,
    label: "contextHandoffSetting.label",
    hint: "contextHandoffSetting.hint",
    code: "CONTEXT_HANDOFF_SETTING_FAILED",
  },
  autoArchiveFinishedSubagents: {
    label: "Automatically archive finished subagents",
    hint: "Archive managed subagents after a successful reply. Failed, stopped and unfinished Goal work stays available. Archived chats can be restored.",
    code: "SUBAGENT_ARCHIVE_SETTING_FAILED",
  },
  cleanUpAgentScratchFiles: {
    label: "Delete agents' scratch files",
    hint: "When a chat is archived, deletes the .tmp files its agent created.",
    code: "SCRATCH_CLEANUP_SETTING_FAILED",
  },
  loadOnlyVisibleChats: {
    label: "Load only visible chats",
    hint: "Stream chat history only for visible panes. Other chats catch up when opened. Running agents, drafts and activity updates continue.",
    code: "CHAT_LOADING_SETTING_FAILED",
  },
  chordsBotsOnOwnComputer: {
    label: "Run Bots on their own computer",
    hint: "This computer only. Applies to the next bot start. If an isolated computer is unavailable, bots run on this computer and the reason is shown.",
    code: "CHORDS_ISOLATION_SETTING_FAILED",
  },
} satisfies Record<
  Setting,
  // `translated` marks copy held as translation keys; the rest is still English text.
  { label: string; hint: string; code: string; translated?: boolean }
>;

export function ContextHandoffSettings({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config } = useDaemonConfig(serverId);
  if (typeof config?.autoContextHandoff !== "boolean") return null;
  return (
    <SettingsSection title={t("contextHandoffSetting.section")}>
      <SettingsCard>
        <HostSetting key={serverId} serverId={serverId} field="autoContextHandoff" />
        <AutoCompactSettingRow serverId={serverId} />
      </SettingsCard>
    </SettingsSection>
  );
}

export function ChatPerformanceSettings({
  serverId,
  heading = true,
}: {
  serverId: string;
  /** Off when the page chrome already names the Performance destination. */
  heading?: boolean;
}) {
  const { config } = useDaemonConfig(serverId);
  if (
    typeof config?.loadOnlyVisibleChats !== "boolean" &&
    typeof config?.autoUnloadHiddenChats !== "boolean" &&
    typeof config?.idleChatUnloadAfterMinutes !== "number"
  )
    return null;
  return <PerformanceSection serverId={serverId} heading={heading} />;
}

/** Cleanup of what finished agents leave behind, shown on Settings > Workspaces. */
export function WorkspaceCleanupSettings({ serverId }: { serverId: string }) {
  const { config } = useDaemonConfig(serverId);
  if (
    typeof config?.autoArchiveFinishedSubagents !== "boolean" &&
    typeof config?.cleanUpAgentScratchFiles !== "boolean"
  )
    return null;
  return (
    <SettingsCard>
      <HostSetting
        key={`${serverId}:archive`}
        serverId={serverId}
        field="autoArchiveFinishedSubagents"
      />
      <HostSetting
        key={`${serverId}:scratch`}
        serverId={serverId}
        field="cleanUpAgentScratchFiles"
      />
    </SettingsCard>
  );
}

/** The Bot isolation switch, shown on Settings > Bots. */
export function BotIsolationSetting({ serverId }: { serverId: string }) {
  return <HostSetting key={serverId} serverId={serverId} field="chordsBotsOnOwnComputer" />;
}

function PerformanceSection({ serverId, heading }: { serverId: string; heading: boolean }) {
  return (
    <SettingsSection title="Performance" heading={heading}>
      <SettingsCard>
        <HostSetting key={`${serverId}:loading`} serverId={serverId} field="loadOnlyVisibleChats" />
        <ChatUnloadingSettings key={`${serverId}:unloading`} serverId={serverId} />
      </SettingsCard>
    </SettingsSection>
  );
}

/** A setting's copy in the active language. */
function useSettingCopy(field: Setting) {
  const { t } = useTranslation();
  const definition = settings[field];
  if (!("translated" in definition)) return definition;
  return { ...definition, label: t(definition.label), hint: t(definition.hint) };
}

function HostSetting({ serverId, field }: { serverId: string; field: Setting }) {
  const { config, patchConfig } = useDaemonConfig(serverId);
  const definition = useSettingCopy(field);
  const connected = useHostRuntimeIsConnected(serverId);
  const isolationSupported = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.botIsolation === true,
  );
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = useCallback(
    async (value: boolean) => {
      if (!connected || pending.current) return;
      pending.current = true;
      setSaving(true);
      setError(null);
      try {
        const saved = await patchConfig({ [field]: value });
        if (saved?.[field] !== value) throw new Error(definition.code);
      } catch {
        setError(
          `Could not save this setting. Reconnect to this computer and try again. (${definition.code})`,
        );
      } finally {
        pending.current = false;
        setSaving(false);
      }
    },
    [connected, patchConfig, field, definition.code],
  );

  // Optional config presence advertises support. Never send this field to an older host.
  const gated = field === "chordsBotsOnOwnComputer";
  if (!gated && typeof config?.[field] !== "boolean") return null;
  if (gated && !config) return null;
  // COMPAT(botIsolation): an older host omits the feature; explain instead of hiding.
  // Absent value on a supporting host counts as on.
  const unsupported = gated && !isolationSupported;
  const ownerOnly = gated && isolationSupported && !isOwner;
  const value = gated ? config?.[field] !== false : config?.[field] === true;
  let hint = definition.hint;
  if (unsupported) {
    hint =
      "This computer needs a newer Amble to run Bots on their own computer. Bots run on this computer.";
  }
  if (ownerOnly) hint = "Only the computer owner can change this.";
  if (saving) hint = "Saving...";
  return (
    <SettingsRow
      label={definition.label}
      hint={hint}
      error={error ?? undefined}
      testID={`${field}-setting`}
    >
      <Switch
        value={unsupported ? false : value}
        onValueChange={save}
        disabled={!connected || saving || unsupported || ownerOnly}
        accessibilityLabel={definition.label}
        testID={`${field}-switch`}
      />
    </SettingsRow>
  );
}
