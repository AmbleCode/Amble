import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { getDesktopHost } from "@/desktop/host";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useSessionStore } from "@/stores/session-store";
import { LockScreenSetupRows } from "./lock-screen-setup-rows";

export const LOCKED_HOST_FAILURE_CODE = "PREVIEW_HOST_UNAVAILABLE" as const;
export interface LockedHostState {
  enabled: boolean;
  desktopEnabled?: boolean;
  locked: boolean;
  observedAt: number | null;
}
type LockedHostEdit = { enabled: boolean } | { desktopEnabled: boolean };
type OwnerRequest = (input?: LockedHostEdit) => Promise<LockedHostState>;
type RenderRows = (rows: ReactNode) => ReactNode;

/** The switch is offered only on the computer itself, so its own platform picks the words. */
const desktopHintKey = () =>
  getDesktopHost()?.platform === "win32"
    ? "settings.hostSections.lockedHost.desktopHintWindows"
    : "settings.hostSections.lockedHost.desktopHint";

const SETUP_ROWS = <LockScreenSetupRows />;

/** The local owner reads HTTP state; paired hosts use only their advertised projection. */
export function LockedHostSettingsSection({
  serverId,
  renderRows,
}: {
  serverId: string;
  renderRows?: RenderRows;
}) {
  const isLocal = useIsLocalDaemon(serverId);
  const advertised = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.lockedHost ?? null,
  );
  if (isLocal) {
    const request = getElectronHost()?.remoteOwner?.lockedHost;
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
  const [state, setState] = useState<LockedHostState | null>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(true);
  const run = useCallback(
    async (input?: LockedHostEdit) => {
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setFailed(false);
      try {
        const next = await request(input);
        if (generation.current === current) setState(next);
      } catch {
        if (generation.current === current) setFailed(true);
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
      void run({ enabled });
    },
    [state, run],
  );
  const changeDesktop = useCallback(
    (desktopEnabled: boolean) => {
      if (state?.desktopEnabled === undefined || inFlight.current) return;
      void run({ desktopEnabled });
    },
    [state, run],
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
      onChange={change}
      onDesktopChange={changeDesktop}
      onRetry={retry}
      setupRows={SETUP_ROWS}
    />
  );
}

function Setting({
  renderRows,
  state,
  pending = false,
  failed = false,
  onChange,
  onDesktopChange,
  onRetry,
  setupRows,
}: {
  renderRows?: RenderRows;
  state: LockedHostState | null;
  pending?: boolean;
  failed?: boolean;
  onChange?: (enabled: boolean) => void;
  onDesktopChange?: (enabled: boolean) => void;
  onRetry?: () => void;
  /** Only on the computer itself. */
  setupRows?: ReactNode;
}) {
  const { t } = useTranslation();
  let status = t("settings.hostSections.lockedHost.loading");
  if (failed) {
    status = t("settings.hostSections.lockedHost.failed");
  } else if (state) {
    status = t(
      state.locked
        ? "settings.hostSections.lockedHost.locked"
        : "settings.hostSections.lockedHost.unlocked",
    );
  }
  const rows = (
    <View testID="locked-host-settings">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("settings.hostSections.lockedHost.label")}</Text>
          <Text
            style={failed ? settingsStyles.rowError : settingsStyles.rowHint}
            accessibilityRole={failed ? "alert" : "text"}
          >
            {status}
          </Text>
        </View>
        {onChange ? (
          <Switch
            value={state?.enabled ?? false}
            onValueChange={onChange}
            disabled={pending || state === null}
            accessibilityLabel={t("settings.hostSections.lockedHost.label")}
            testID="locked-host-toggle"
          />
        ) : (
          <Text testID="locked-host-read-only" style={settingsStyles.rowValue}>
            {t(
              state?.enabled
                ? "settings.hostSections.lockedHost.enabled"
                : "settings.hostSections.lockedHost.disabled",
            )}
          </Text>
        )}
      </View>
      {state?.desktopEnabled !== undefined && onDesktopChange ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowTitle}>
              {t("settings.hostSections.lockedHost.desktopLabel")}
            </Text>
            <Text style={settingsStyles.rowHint}>{t(desktopHintKey())}</Text>
          </View>
          <Switch
            value={state.desktopEnabled}
            onValueChange={onDesktopChange}
            disabled={pending}
            accessibilityLabel={t("settings.hostSections.lockedHost.desktopLabel")}
            testID="locked-desktop-toggle"
          />
        </View>
      ) : null}
      {setupRows}
      {failed && onRetry ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <Text selectable style={settingsStyles.diagnosticCode} testID="locked-host-failure-code">
            {LOCKED_HOST_FAILURE_CODE}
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
    <SettingsSection title={t("settings.hostSections.lockedHost.title")} heading={false}>
      <View style={settingsStyles.card}>{rows}</View>
    </SettingsSection>
  );
}
