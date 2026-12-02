import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";

export const WEB_ACCESS_FAILURE_CODE = "WEB_ACCESS_UNAVAILABLE" as const;
export interface WebAccessState {
  enabled: boolean;
  /** Added by updated local hosts; older hosts retain their permission-only response. */
  relayConfigured?: boolean;
}
type OwnerRequest = (input?: { enabled: boolean }) => Promise<WebAccessState>;
type RenderRows = (rows: ReactNode) => ReactNode;

/**
 * The local owner reads the host-owned gate over local IPC; a paired client only
 * sees the read-only projection the host advertises in `server_info.features`.
 * No remote client can turn the host back onto the web.
 */
export function WebAccessSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  const advertised = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.webAccess ?? null,
  );
  if (isLocal) {
    const request = getElectronHost()?.remoteOwner?.webAccess;
    return request ? (
      <LocalSettings key={serverId} request={request} renderRows={renderRows} />
    ) : (
      (renderRows?.(null) ?? null)
    );
  }
  return advertised ? (
    <Setting state={advertised} renderRows={renderRows} />
  ) : (
    (renderRows?.(null) ?? null)
  );
}

function LocalSettings({
  request,
  renderRows,
}: {
  request: OwnerRequest;
  renderRows?: RenderRows;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<WebAccessState | null>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activationFailed, setActivationFailed] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(true);
  const run = useCallback(
    async (input?: { enabled: boolean }) => {
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setFailed(false);
      setActivationFailed(false);
      try {
        const next = await request(input);
        if (generation.current === current) setState(next);
      } catch {
        if (generation.current === current) {
          setFailed(true);
          setActivationFailed(input?.enabled === true);
        }
      } finally {
        if (generation.current === current) {
          inFlight.current = false;
          setPending(false);
        }
      }
    },
    [request],
  );
  useEffect(() => {
    void run();
    return () => {
      generation.current += 1;
    };
  }, [run]);
  const change = useCallback(
    (enabled: boolean) => {
      if (!state || inFlight.current) return;
      if (enabled) {
        void run({ enabled: true });
        return;
      }
      void confirmDialog({
        title: t("settings.hostSections.webAccess.confirmTitle"),
        message: t("settings.hostSections.webAccess.confirmMessage"),
        confirmLabel: t("settings.hostSections.webAccess.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed && !inFlight.current) void run({ enabled: false });
        return undefined;
      });
    },
    [state, run, t],
  );
  const retry = useCallback(() => {
    if (!inFlight.current) void run();
  }, [run]);
  return (
    <Setting
      renderRows={renderRows}
      state={state}
      pending={pending}
      failed={failed}
      activationFailed={activationFailed}
      onChange={change}
      onRetry={retry}
    />
  );
}

function statusKey(
  state: WebAccessState | null,
  failed: boolean,
  activationFailed: boolean,
): string {
  if (failed) return activationFailed ? "activationFailed" : "failed";
  if (!state) return "loading";
  if (!state.enabled) return "off";
  if (state.relayConfigured === false) return "connectionDisabled";
  return "on";
}

function Setting({
  renderRows,
  state,
  pending = false,
  failed = false,
  activationFailed = false,
  onChange,
  onRetry,
}: {
  renderRows?: RenderRows;
  state: WebAccessState | null;
  pending?: boolean;
  failed?: boolean;
  activationFailed?: boolean;
  onChange?: (enabled: boolean) => void;
  onRetry?: () => void;
}) {
  const { t } = useTranslation();
  const status = t(`settings.hostSections.webAccess.${statusKey(state, failed, activationFailed)}`);
  const rows = (
    <View testID="web-access-settings">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("settings.hostSections.webAccess.label")}</Text>
          <Text
            style={failed ? settingsStyles.rowError : settingsStyles.rowHint}
            accessibilityRole={failed ? "alert" : "text"}
          >
            {status}
          </Text>
        </View>
        {onChange ? (
          <Switch
            value={state?.enabled === true && state.relayConfigured !== false}
            onValueChange={onChange}
            disabled={pending || state === null}
            accessibilityLabel={t("settings.hostSections.webAccess.label")}
            testID="web-access-toggle"
          />
        ) : (
          <Text testID="web-access-read-only" style={settingsStyles.rowValue}>
            {t(
              state?.enabled
                ? "settings.hostSections.webAccess.readOnlyOn"
                : "settings.hostSections.webAccess.readOnlyOff",
            )}
          </Text>
        )}
      </View>
      {failed && onRetry ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <Text selectable style={settingsStyles.diagnosticCode} testID="web-access-failure-code">
            {WEB_ACCESS_FAILURE_CODE}
          </Text>
          <Button variant="outline" size="sm" onPress={onRetry} disabled={pending}>
            {t("common.actions.retry")}
          </Button>
        </View>
      ) : null}
    </View>
  );
  if (renderRows) return renderRows(rows);
  return (
    <SettingsSection title={t("settings.hostSections.webAccess.title")} heading={false}>
      <View style={settingsStyles.card}>{rows}</View>
    </SettingsSection>
  );
}
