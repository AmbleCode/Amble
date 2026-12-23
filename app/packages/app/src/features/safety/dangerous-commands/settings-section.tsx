import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { SettingsInfoTip } from "@/components/settings/headings/settings-info-tip";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import type {
  DangerousCommandMode,
  DangerousCommandPolicySnapshot,
} from "@getpaseo/protocol/dangerous-commands";
import { DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

/** The slice of the daemon client this row uses, so the row is testable without a socket. */
export interface DangerousCommandPolicyClient {
  dangerousCommandPolicy: {
    get(): Promise<{ policy: DangerousCommandPolicySnapshot }>;
    set(mode: DangerousCommandMode): Promise<{ policy: DangerousCommandPolicySnapshot }>;
  };
}

type RenderRows = (rows: ReactNode) => ReactNode;

export type DangerousCommandPolicyStatusKey =
  | "loading"
  | "on"
  | "off"
  | "environmentOff"
  | "unreadable"
  | "failed";

/** One place decides what the row says, so a disabled switch always has a stated reason. */
export function dangerousCommandPolicyStatus(
  policy: DangerousCommandPolicySnapshot | null,
  failed: boolean,
): DangerousCommandPolicyStatusKey {
  if (failed) return "failed";
  if (!policy) return "loading";
  if (policy.environmentOverride) return "environmentOff";
  if (policy.fileState === "unreadable") return "unreadable";
  return policy.effectiveMode === "off" ? "off" : "on";
}

/** A switch is offered only while the saved file can decide the outcome. */
export function canChangeDangerousCommandPolicy(
  policy: DangerousCommandPolicySnapshot | null,
): boolean {
  return !!policy && policy.environmentOverride === null && policy.fileState !== "unreadable";
}

const failureCodes: ReadonlySet<string> = new Set(
  Object.values(DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES),
);

/**
 * Settings > this computer > Permissions. Owner only and gated once on
 * `server_info.features.dangerousCommandPolicy`; an older host shows nothing.
 */
export function DangerousCommandPolicySettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const supported = useHostFeature(serverId, "dangerousCommandPolicy");
  const isOwner = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const client = useHostRuntimeClient(serverId) as DangerousCommandPolicyClient | null;
  if (!supported || !isOwner || !client) return renderRows?.(null) ?? null;
  return <Connected key={serverId} client={client} renderRows={renderRows} />;
}

function Connected({
  client,
  renderRows,
}: {
  client: DangerousCommandPolicyClient;
  renderRows?: RenderRows;
}) {
  const { t } = useTranslation();
  const [policy, setPolicy] = useState<DangerousCommandPolicySnapshot | null>(null);
  const [pending, setPending] = useState(true);
  const [failureCode, setFailureCode] = useState<string | null>(null);
  const generation = useRef(0);
  const inFlight = useRef(true);

  const refresh = useCallback(async () => {
    const current = ++generation.current;
    inFlight.current = true;
    setPending(true);
    try {
      const next = await client.dangerousCommandPolicy.get();
      if (generation.current === current) setPolicy(next.policy);
    } catch (error) {
      if (generation.current === current)
        setFailureCode(codeOf(error) ?? DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.UNAVAILABLE);
    } finally {
      if (generation.current === current) {
        inFlight.current = false;
        setPending(false);
      }
    }
  }, [client]);

  useEffect(() => {
    void refresh();
    return () => {
      generation.current += 1;
    };
  }, [refresh]);

  const save = useCallback(
    async (mode: DangerousCommandMode) => {
      if (inFlight.current) return;
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setFailureCode(null);
      try {
        const next = await client.dangerousCommandPolicy.set(mode);
        if (generation.current === current) {
          setPolicy(next.policy);
          inFlight.current = false;
          setPending(false);
        }
        return;
      } catch (error) {
        if (generation.current !== current) return;
        setFailureCode(codeOf(error) ?? DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.UNAVAILABLE);
      }
      // The host's honest snapshot is the only state worth showing after a refusal.
      inFlight.current = false;
      setPending(false);
      void refresh();
    },
    [client, refresh],
  );

  const change = useCallback(
    (on: boolean) => {
      if (inFlight.current) return;
      if (on) {
        setFailureCode(null);
        void save("floor");
        return;
      }
      void confirmDialog({
        title: t("dangerousCommands.confirm.title"),
        message: t("dangerousCommands.confirm.message"),
        confirmLabel: t("dangerousCommands.confirm.action"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed && !inFlight.current) {
          setFailureCode(null);
          void save("off");
        }
        return undefined;
      });
    },
    [save, t],
  );

  const retry = useCallback(() => {
    if (inFlight.current) return;
    setFailureCode(null);
    void refresh();
  }, [refresh]);

  const rows = (
    <Setting
      policy={policy}
      pending={pending}
      failureCode={failureCode}
      onChange={change}
      onRetry={retry}
    />
  );
  if (renderRows) return renderRows(rows);
  return (
    <SettingsSection title={t("dangerousCommands.title")} heading={false}>
      <View style={settingsStyles.card}>{rows}</View>
    </SettingsSection>
  );
}

function codeOf(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && failureCodes.has(code) ? code : null;
}

/** The row's one description: what the check does now. Nothing when the host never said. */
function descriptionKey(
  policy: DangerousCommandPolicySnapshot | null,
  failed: boolean,
): string | null {
  if (!policy) return failed ? null : "dangerousCommands.status.loading";
  if (policy.effectiveMode === "off" && policy.fileState !== "unreadable")
    return "dangerousCommands.status.off";
  return "dangerousCommands.hint";
}

/** `saveFailed` for a write the host refused; `failed` when the state itself is unavailable. */
function failureMessageKey(code: string | null): string {
  switch (code) {
    case DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.UNREADABLE:
      return "dangerousCommands.status.unreadable";
    case DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.ENVIRONMENT_OVERRIDE:
      return "dangerousCommands.status.environmentOff";
    case DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.SAVE_FAILED:
      return "dangerousCommands.status.saveFailed";
    default:
      return "dangerousCommands.status.failed";
  }
}

export function Setting({
  policy,
  pending = false,
  failureCode = null,
  onChange,
  onRetry,
}: {
  policy: DangerousCommandPolicySnapshot | null;
  pending?: boolean;
  failureCode?: string | null;
  onChange?: (on: boolean) => void;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const failed = failureCode !== null;
  const statusKey = dangerousCommandPolicyStatus(policy, failed);
  const editable = canChangeDangerousCommandPolicy(policy);
  const diagnostic = failureCode ?? DANGEROUS_COMMAND_POLICY_DIAGNOSTIC_CODES.UNAVAILABLE;
  const description = descriptionKey(policy, failed);
  const infoTip = useMemo(
    () => (
      <SettingsInfoTip
        title={t("dangerousCommands.title")}
        info={t("dangerousCommands.examples")}
        testID="dangerous-command-info"
      />
    ),
    [t],
  );
  // A second line only for what the description and the switch cannot say.
  let statusMessage: string | null = null;
  if (failed) statusMessage = t(failureMessageKey(failureCode));
  else if (statusKey === "environmentOff" || statusKey === "unreadable")
    statusMessage = t(`dangerousCommands.status.${statusKey}`);
  const hint =
    description || statusMessage ? (
      <>
        {description ? (
          <Text testID="dangerous-command-description" style={localStyles.hint}>
            {t(description)}
          </Text>
        ) : null}
        {statusMessage ? (
          <Text
            testID="dangerous-command-status"
            style={failed ? settingsStyles.rowError : localStyles.hint}
            accessibilityRole={failed ? "alert" : "text"}
          >
            {statusMessage}
          </Text>
        ) : null}
      </>
    ) : undefined;
  const failureCodeHint = useMemo(
    () => (
      <Text
        selectable
        style={settingsStyles.diagnosticCode}
        testID="dangerous-command-failure-code"
      >
        {diagnostic}
      </Text>
    ),
    [diagnostic],
  );
  return (
    <View testID="dangerous-command-settings">
      <SettingsRow label={t("dangerousCommands.title")} labelAccessory={infoTip} hint={hint}>
        {onChange ? (
          <Switch
            value={policy?.effectiveMode === "floor" && policy.fileState !== "unreadable"}
            onValueChange={onChange}
            disabled={pending || !editable}
            accessibilityLabel={t("dangerousCommands.title")}
            testID="dangerous-command-toggle"
          />
        ) : null}
      </SettingsRow>
      {failed && onRetry ? (
        <SettingsRow hint={failureCodeHint}>
          <Button variant="outline" size="sm" onPress={onRetry} disabled={pending}>
            {t("dangerousCommands.retry")}
          </Button>
        </SettingsRow>
      ) : null}
    </View>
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
