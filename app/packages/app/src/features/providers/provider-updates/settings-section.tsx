import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { AutomaticProviderUpdateStatus } from "@getpaseo/protocol/messages";
import { SettingsCard, SettingsSection, SettingsSwitch } from "@/components/settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";

type RenderRows = (rows: ReactNode) => ReactNode;

const PROVIDER_LABELS: Record<string, string> = {
  codex: "Codex",
  claude: "Claude Code",
  opencode: "OpenCode",
  copilot: "GitHub Copilot",
  pi: "Pi",
  omp: "Oh My Pi",
};

function providerLabel(provider: string): string {
  return PROVIDER_LABELS[provider] ?? provider;
}

function checkedAtLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function statusHintLines(status: AutomaticProviderUpdateStatus, t: TFunction): string[] {
  const lines = [
    t("settings.hostSections.providerUpdates.lastChecked", {
      time: checkedAtLabel(status.lastCheckedAt),
    }),
  ];
  if (status.updated.length > 0) {
    lines.push(
      t("settings.hostSections.providerUpdates.status.updated", {
        providers: status.updated.map(providerLabel).join(", "),
      }),
    );
  }
  for (const failure of status.failures.slice(0, 3)) {
    lines.push(
      t("settings.hostSections.providerUpdates.status.failed", {
        provider: providerLabel(failure.provider),
        reason: failure.message,
      }),
    );
  }
  for (const skip of (status.skipped ?? []).slice(0, 3)) lines.push(skip.message);
  if (status.result === "up_to_date" && (status.checked > 0 || !status.skipped?.length)) {
    lines.push(
      t(
        status.checked > 0
          ? "settings.hostSections.providerUpdates.status.upToDate"
          : "settings.hostSections.providerUpdates.status.noneChecked",
      ),
    );
  } else if (status.result === "failed" && status.failures.length === 0) {
    lines.push(t("settings.hostSections.providerUpdates.status.failedUnknown"));
  }
  return lines;
}

export function ProviderUpdatesSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const supported = useHostFeature(serverId, "providerInstallation");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  return supported && canManage ? (
    <HostSetting key={serverId} serverId={serverId} renderRows={renderRows} />
  ) : (
    (renderRows?.(null) ?? null)
  );
}

function HostSetting({ serverId, renderRows }: { serverId: string; renderRows?: RenderRows }) {
  const { t } = useTranslation();
  const connected = useHostRuntimeIsConnected(serverId);
  const { config, isLoading, patchConfig } = useDaemonConfig(serverId);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const change = useCallback(
    async (enabled: boolean) => {
      if (!connected || !config || inFlight.current) return;
      inFlight.current = true;
      setPending(true);
      setFailed(false);
      try {
        const saved = await patchConfig({ autoUpdateProviderClis: enabled });
        if (saved?.autoUpdateProviderClis !== enabled)
          throw new Error("PROVIDER_AUTO_UPDATE_SAVE_FAILED");
      } catch {
        if (mounted.current) setFailed(true);
      } finally {
        inFlight.current = false;
        if (mounted.current) setPending(false);
      }
    },
    [connected, config, patchConfig],
  );

  // Older peers omit this optional field; never offer a setting they cannot save.
  if (config && config.autoUpdateProviderClis === undefined)
    return renderRows ? renderRows(null) : null;
  let hint: "hint" | "offline" | "saving" | "loading" | "unavailable" = "hint";
  if (!connected) hint = "offline";
  else if (pending) hint = "saving";
  else if (isLoading) hint = "loading";
  else if (!config) hint = "unavailable";
  const status = config?.autoUpdateProviderClisStatus;
  const hintLines = [
    t(`settings.hostSections.providerUpdates.${hint}`),
    ...(hint === "hint" && config?.autoUpdateProviderClis === true && status
      ? statusHintLines(status, t)
      : []),
  ];
  const rows = (
    <View testID="provider-updates-settings">
      <SettingsSwitch
        label={t("settings.hostSections.providerUpdates.label")}
        hint={hintLines.join("\n")}
        error={failed ? t("settings.hostSections.providerUpdates.failed") : undefined}
        value={config?.autoUpdateProviderClis === true}
        disabled={!connected || !config || isLoading || pending}
        onValueChange={change}
      />
    </View>
  );
  if (renderRows) return renderRows(rows);
  return (
    <SettingsSection title={t("settings.hostSections.providerUpdates.title")} heading={false}>
      <SettingsCard>{rows}</SettingsCard>
    </SettingsSection>
  );
}
