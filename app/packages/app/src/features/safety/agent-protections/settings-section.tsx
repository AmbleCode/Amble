import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  AGENT_PROTECTION_KEYS,
  type AgentProtectionKey,
  type AgentProtections,
} from "@getpaseo/protocol/agent-protections";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";

/** The slice of the daemon client this section uses, so it is testable without a socket. */
export interface AgentProtectionsClient {
  agentProtections: {
    get(): Promise<{ protections: AgentProtections }>;
    set(changes: Partial<AgentProtections>): Promise<{ protections: AgentProtections }>;
  };
}

/**
 * Settings > this computer > Permissions > Security. Owner only and gated once on
 * `server_info.features.agentProtections`; an older host shows nothing.
 */
export function AgentProtectionsSettingsSection({ serverId }: { serverId: string }) {
  const supported = useHostFeature(serverId, "agentProtections");
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as AgentProtectionsClient | null;
  if (!supported || !isOwner || !client) return null;
  return <Connected key={serverId} client={client} />;
}

type Failure = "failed" | "saveFailed" | null;

function Connected({ client }: { client: AgentProtectionsClient }) {
  const { t } = useTranslation();
  const [protections, setProtections] = useState<AgentProtections | null>(null);
  const [pending, setPending] = useState(true);
  const [failure, setFailure] = useState<Failure>(null);
  const generation = useRef(0);
  const inFlight = useRef(true);

  const run = useCallback(
    async (request: () => Promise<{ protections: AgentProtections }>, onError: Failure) => {
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setFailure(null);
      try {
        const next = await request();
        if (generation.current === current) setProtections(next.protections);
      } catch {
        if (generation.current === current) setFailure(onError);
      } finally {
        if (generation.current === current) {
          inFlight.current = false;
          setPending(false);
        }
      }
    },
    [],
  );

  const refresh = useCallback(
    () => run(() => client.agentProtections.get(), "failed"),
    [client, run],
  );

  useEffect(() => {
    void refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh]);

  const change = useCallback(
    async (key: AgentProtectionKey, on: boolean) => {
      if (inFlight.current) return;
      if (!on) {
        const confirmed = await confirmDialog({
          title: t("agentProtections.confirm.title"),
          message: t(`agentProtections.items.${key}.warning`),
          confirmLabel: t("agentProtections.confirm.action"),
          cancelLabel: t("common.actions.cancel"),
          destructive: true,
        });
        if (!confirmed || inFlight.current) return;
      }
      await run(() => client.agentProtections.set({ [key]: on }), "saveFailed");
    },
    [client, run, t],
  );

  const retry = useCallback(() => {
    if (!inFlight.current) void refresh();
  }, [refresh]);

  const statusHint = useMemo(
    () => (
      <Text
        testID="agent-protections-status"
        style={failure ? settingsStyles.rowError : localStyles.hint}
        accessibilityRole={failure ? "alert" : "text"}
      >
        {t(`agentProtections.status.${failure ?? "loading"}`)}
      </Text>
    ),
    [failure, t],
  );

  return (
    <SettingsSection
      title={t("agentProtections.title")}
      info={t("agentProtections.info")}
      testID="agent-protections-settings"
    >
      <SettingsCard>
        {AGENT_PROTECTION_KEYS.map((key) => (
          <ProtectionRow
            key={key}
            protection={key}
            // Unknown state reads as protected, which is what the host does.
            value={protections?.[key] !== false}
            disabled={pending || !protections}
            onChange={change}
          />
        ))}
        {failure || !protections ? (
          <SettingsRow hint={statusHint}>
            {failure ? (
              <Button variant="outline" size="sm" onPress={retry} disabled={pending}>
                {t("agentProtections.retry")}
              </Button>
            ) : null}
          </SettingsRow>
        ) : null}
      </SettingsCard>
    </SettingsSection>
  );
}

function ProtectionRow({
  protection,
  value,
  disabled,
  onChange,
}: {
  protection: AgentProtectionKey;
  value: boolean;
  disabled: boolean;
  onChange: (key: AgentProtectionKey, on: boolean) => void;
}) {
  const { t } = useTranslation();
  const title = t(`agentProtections.items.${protection}.title`);
  const toggle = useCallback((on: boolean) => onChange(protection, on), [onChange, protection]);
  return (
    <SettingsRow label={title} hint={t(`agentProtections.items.${protection}.hint`)}>
      <Switch
        value={value}
        onValueChange={toggle}
        disabled={disabled}
        accessibilityLabel={title}
        testID={`agent-protection-${protection}`}
      />
    </SettingsRow>
  );
}

const localStyles = StyleSheet.create((theme) => ({
  hint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
}));
