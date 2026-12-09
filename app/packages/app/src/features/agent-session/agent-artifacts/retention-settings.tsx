import { useCallback, useMemo, useRef, useState } from "react";
import { SettingsCard, SettingsSection, SettingsSelect } from "@/components/settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

/** Days offered; 0 keeps artifacts until they or their chat are deleted. */
const CHOICES = [5, 30, 90, 0];
const HINT =
  "Counted from when a chat is archived. Removes the saved list and this computer's copies, never files in your projects. Deleting a chat removes them at once.";

function choiceLabel(days: number): string {
  if (days === 0) return "Never";
  return days === 1 ? "After 1 day" : `After ${days} days`;
}

/** How long a computer keeps the artifacts of an archived chat. */
export function ArtifactRetentionSettings({ serverId }: { serverId: string }) {
  const { config, patchConfig } = useDaemonConfig(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const pending = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const days = config?.chatArtifactRetentionDays;
  const options = useMemo(
    () =>
      [...new Set([...CHOICES, ...(days === undefined ? [] : [days])])]
        // Never sorts last.
        .sort((a, b) => (a || Infinity) - (b || Infinity))
        .map((value) => ({ value: String(value), label: choiceLabel(value) })),
    [days],
  );
  const save = useCallback(
    async (value: string) => {
      if (!connected || !owner || pending.current) return;
      pending.current = true;
      setSaving(true);
      setError(undefined);
      try {
        const saved = await patchConfig({ chatArtifactRetentionDays: Number(value) });
        if (saved?.chatArtifactRetentionDays !== Number(value)) {
          throw new Error("ARTIFACT_RETENTION_SETTING_FAILED");
        }
      } catch {
        setError(
          "Could not save. Reconnect to this computer and try again. (ARTIFACT_RETENTION_SETTING_FAILED)",
        );
      } finally {
        pending.current = false;
        setSaving(false);
      }
    },
    [connected, owner, patchConfig],
  );
  // Absent on hosts that keep no artifact record; never send them the field.
  if (typeof days !== "number") return null;
  let hint = HINT;
  if (!connected) hint = "Connect to this computer to change its settings.";
  else if (!owner) hint = "Full Access is required to change this computer's settings.";
  else if (saving) hint = "Saving...";
  return (
    <SettingsSection title="Artifacts">
      <SettingsCard>
        <SettingsSelect
          label="Delete artifacts of archived chats"
          hint={hint}
          error={error}
          value={String(days)}
          options={options}
          onValueChange={save}
          disabled={!connected || !owner || saving}
          testID="chatArtifactRetentionDays-setting"
        />
      </SettingsCard>
    </SettingsSection>
  );
}
