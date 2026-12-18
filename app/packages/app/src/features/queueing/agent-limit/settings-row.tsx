import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsSelect } from "@/components/settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useSessionStore } from "@/stores/session-store";
import { agentLimitChoices } from "./choices";

/** How many agents this computer runs at once. Hidden on hosts without the setting. */
export function AgentLimitRow({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { config, patchConfig } = useDaemonConfig(serverId);
  const owner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  // COMPAT(agentLimit): added in 0.2.7. Absent on older hosts; never send them the field.
  const limit = config?.maxRunningAgents;
  const options = useMemo(
    () =>
      agentLimitChoices(limit).map((value) => ({
        value: String(value),
        label: value === 0 ? t("agentLimit.off") : String(value),
      })),
    [limit, t],
  );
  const save = useCallback(
    async (value: string) => {
      setSaving(true);
      setError(undefined);
      try {
        const saved = await patchConfig({ maxRunningAgents: Number(value) });
        if (saved?.maxRunningAgents !== Number(value)) throw new Error("AGENT_LIMIT_NOT_SAVED");
      } catch {
        setError(t("agentLimit.saveFailed"));
      } finally {
        setSaving(false);
      }
    },
    [patchConfig, t],
  );
  if (typeof limit !== "number") return null;
  return (
    <SettingsSelect
      label={t("agentLimit.title")}
      hint={t("agentLimit.hint")}
      error={error}
      value={String(limit)}
      options={options}
      onValueChange={save}
      disabled={!owner || saving}
      testID="host-page-agent-limit"
    />
  );
}
