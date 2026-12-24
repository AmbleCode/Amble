import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { EditingTextInput } from "@/components/ui/text-input";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { settingsStyles } from "@/styles/settings";
import { getElectronHost } from "@/desktop/electron/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import type { EditingTextInputHandle } from "@/components/ui/text-input/types";
import { parseAllowlist, toggleAllowlistApp } from "./allowlist";
import { AmbleControlSetting, type AmbleControlState } from "./amble-control";
import { ComputerUseAppPicker } from "./app-picker";
import { OwnerComputerUseBots } from "./bot-list";
import { TalkControlSetting } from "./talk-control";

export interface ComputerUseState {
  enabled: boolean;
  appAllowlist: string[];
  /** Absent on a host older than the Amble switch, which behaves as off. */
  ambleControl?: AmbleControlState;
  helperInstalled: boolean;
  supported: boolean;
  minimumMacosVersion?: string;
}

export interface ComputerUseChange {
  enabled: boolean;
  appAllowlist?: string[];
  ambleControl?: AmbleControlState;
}

export type OwnerRequest = (input?: ComputerUseChange) => Promise<ComputerUseState>;

export const AMBLE_CONTROL_OFF: AmbleControlState = { enabled: false, mode: "ask", bots: false };

const AllowlistInput = withUnistyles(EditingTextInput, (theme) => ({
  placeholderTextColor: theme.colors.foregroundMuted,
}));

/**
 * The local owner reads and writes the host-owned computer-use switch over local
 * IPC. A paired client only sees the read-only `server_info.features` projection,
 * so no remote device can grant itself desktop control.
 */
export function ComputerUseSettingsSection({ serverId }: { serverId: string }) {
  const isLocal = useIsLocalDaemon(serverId);
  const advertised = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.computerUse ?? null,
  );
  if (!isLocal) return advertised ? <ReadOnly enabled={advertised.enabled} /> : null;
  const owner = getElectronHost()?.remoteOwner;
  const request = owner?.computerUse;
  return request ? (
    <LocalSettings
      key={serverId}
      serverId={serverId}
      request={request}
      loadInstalledApps={owner?.computerUseApps}
    />
  ) : null;
}

function LocalSettings({
  serverId,
  request,
  loadInstalledApps,
}: {
  serverId: string;
  request: OwnerRequest;
  /** Absent on a desktop build older than the browse picker; typing names still works. */
  loadInstalledApps?: () => Promise<{ apps: string[] }>;
}) {
  const { t } = useTranslation();
  const placeholderKey = allowlistPlaceholderKey(getElectronHost()?.platform);
  const [state, setState] = useState<ComputerUseState | null>(null);
  const [draft, setDraft] = useState("");
  const [browsing, setBrowsing] = useState(false);
  const inputRef = useRef<EditingTextInputHandle>(null);
  const [pending, setPending] = useState(true);
  const [failed, setFailed] = useState(false);
  const [ambleFailed, setAmbleFailed] = useState(false);
  const generation = useRef(0);
  const inFlight = useRef(true);

  const apply = useCallback(
    async (input?: ComputerUseChange) => {
      const current = ++generation.current;
      inFlight.current = true;
      setPending(true);
      setFailed(false);
      setAmbleFailed(false);
      try {
        const next = await request(input);
        if (generation.current !== current) return;
        setState(next);
        if (input === undefined) setDraft(next.appAllowlist.join("\n"));
      } catch {
        if (generation.current === current) {
          if (input?.ambleControl) reloadAfterAmbleRefusal(request, setState, setAmbleFailed);
          else setFailed(true);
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
    void apply();
    return () => {
      generation.current += 1;
    };
  }, [apply]);

  const toggle = useCallback(
    (enabled: boolean) => {
      if (!state || inFlight.current) return;
      if (!enabled) {
        void apply({ enabled: false, appAllowlist: state.appAllowlist });
        return;
      }
      void confirmDialog({
        title: t("settings.ambleTools.computerUse.confirmTitle"),
        message: t("settings.ambleTools.computerUse.confirmMessage"),
        confirmLabel: t("settings.ambleTools.computerUse.confirmAction"),
        cancelLabel: t("common.actions.cancel"),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed && !inFlight.current) {
          void apply({ enabled: true, appAllowlist: state.appAllowlist });
        }
        return undefined;
      });
    },
    [apply, state, t],
  );

  const changeAmble = useCallback(
    (ambleControl: AmbleControlState) => {
      if (!state || inFlight.current) return;
      void apply({ enabled: state.enabled, appAllowlist: state.appAllowlist, ambleControl });
    },
    [apply, state],
  );

  const saveAllowlist = useCallback(() => {
    if (!state || inFlight.current) return;
    void apply({ enabled: state.enabled, appAllowlist: parseAllowlist(draft) });
  }, [apply, draft, state]);

  const toggleApp = useCallback(
    (app: string) => {
      const next = toggleAllowlistApp(draft, app);
      setDraft(next);
      inputRef.current?.replaceText(next);
    },
    [draft],
  );
  const openBrowse = useCallback(() => setBrowsing(true), []);
  const closeBrowse = useCallback(() => setBrowsing(false), []);

  const unsupported = state !== null && !state.supported;
  const status = localStatusText(state, unsupported, t);

  return (
    <View style={settingsStyles.card} testID="computer-use-settings">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("settings.ambleTools.computerUse.label")}</Text>
          <Text style={settingsStyles.rowHint}>{t("settings.ambleTools.computerUse.hint")}</Text>
          <Text
            style={failed ? settingsStyles.rowError : settingsStyles.rowHint}
            accessibilityRole={failed ? "alert" : "text"}
            testID="computer-use-status"
          >
            {failed ? t("settings.ambleTools.computerUse.failed") : status}
          </Text>
        </View>
        <Switch
          value={state?.enabled === true && !unsupported}
          onValueChange={toggle}
          disabled={pending || state === null || unsupported}
          accessibilityLabel={t("settings.ambleTools.computerUse.label")}
          testID="computer-use-toggle"
        />
      </View>

      {state?.supported && !state.helperInstalled ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
          <Text style={settingsStyles.rowHint}>
            {t("settings.ambleTools.computerUse.helperMissing")}
          </Text>
        </View>
      ) : null}

      {state && !unsupported ? (
        <AllowlistRow
          inputRef={inputRef}
          draft={draft}
          onChangeDraft={setDraft}
          pending={pending}
          placeholder={t(placeholderKey)}
          onBrowse={loadInstalledApps ? openBrowse : undefined}
          onSave={saveAllowlist}
        />
      ) : null}
      <AmbleControlRow
        state={state}
        unsupported={unsupported}
        pending={pending}
        failed={ambleFailed}
        onChange={changeAmble}
      />
      <OwnerComputerUseBots state={state} request={request} />
      <TalkControlSetting
        serverId={serverId}
        enabled={state?.enabled === true}
        supported={state?.supported !== false}
      />
      {loadInstalledApps ? (
        <ComputerUseAppPicker
          visible={browsing}
          onClose={closeBrowse}
          draft={draft}
          onToggle={toggleApp}
          loadInstalledApps={loadInstalledApps}
        />
      ) : null}
    </View>
  );
}

function AmbleControlRow({
  state,
  unsupported,
  pending,
  failed,
  onChange,
}: {
  state: ComputerUseState | null;
  unsupported: boolean;
  pending: boolean;
  failed: boolean;
  onChange: (next: AmbleControlState) => void;
}) {
  if (!state?.enabled || unsupported) return null;
  return (
    <AmbleControlSetting
      value={state.ambleControl ?? AMBLE_CONTROL_OFF}
      pending={pending}
      failed={failed}
      onChange={onChange}
    />
  );
}

/**
 * A refused Amble change is not a failure of the main switch: say so on the Amble row and show
 * what is saved, because the host refuses a widening while an agent is acting on Amble.
 */
function reloadAfterAmbleRefusal(
  request: OwnerRequest,
  setState: (state: ComputerUseState) => void,
  setAmbleFailed: (failed: boolean) => void,
) {
  setAmbleFailed(true);
  void request()
    .then(setState)
    .catch(() => undefined);
}

function localStatusText(
  state: ComputerUseState | null,
  unsupported: boolean,
  t: (key: string, options?: Record<string, unknown>) => string,
) {
  if (unsupported && state) {
    return t("settings.ambleTools.computerUse.unsupportedOs", {
      version: state.minimumMacosVersion ?? "14.0",
    });
  }
  return statusLabel(state, t);
}

function AllowlistRow({
  inputRef,
  draft,
  onChangeDraft,
  pending,
  placeholder,
  onBrowse,
  onSave,
}: {
  inputRef: RefObject<EditingTextInputHandle | null>;
  draft: string;
  onChangeDraft: (text: string) => void;
  pending: boolean;
  placeholder: string;
  onBrowse?: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>
          {t("settings.ambleTools.computerUse.allowlistLabel")}
        </Text>
        <Text style={settingsStyles.rowHint}>
          {t("settings.ambleTools.computerUse.allowlistHint")}
        </Text>
        <AllowlistInput
          ref={inputRef}
          initialValue={draft}
          onChangeText={onChangeDraft}
          multiline
          editable={!pending}
          placeholder={placeholder}
          accessibilityLabel={t("settings.ambleTools.computerUse.allowlistLabel")}
          testID="computer-use-allowlist"
          style={settingsStyles.allowlistInput}
        />
      </View>
      <View style={styles.actions}>
        {onBrowse ? (
          <Button
            variant="outline"
            size="sm"
            onPress={onBrowse}
            disabled={pending}
            accessibilityLabel={t("settings.ambleTools.computerUse.browse")}
            testID="computer-use-browse-apps"
          >
            {t("settings.ambleTools.computerUse.browse")}
          </Button>
        ) : null}
        <Button
          variant="outline"
          size="sm"
          onPress={onSave}
          disabled={pending}
          accessibilityLabel={t("settings.ambleTools.computerUse.saveAllowlist")}
          testID="computer-use-save-allowlist"
        >
          {t("settings.ambleTools.computerUse.saveAllowlist")}
        </Button>
      </View>
    </View>
  );
}

function ReadOnly({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={settingsStyles.card} testID="computer-use-settings">
      <View style={settingsStyles.row} testID="computer-use-read-only">
        <View style={settingsStyles.rowContent}>
          <Text style={settingsStyles.rowTitle}>{t("settings.ambleTools.computerUse.label")}</Text>
          <Text style={settingsStyles.rowHint}>
            {t(
              enabled
                ? "settings.ambleTools.computerUse.readOnlyOn"
                : "settings.ambleTools.computerUse.readOnlyOff",
            )}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  actions: { gap: theme.spacing[2] },
}));

function statusLabel(state: ComputerUseState | null, t: (key: string) => string): string {
  if (!state) return t("settings.ambleTools.computerUse.loading");
  return t(
    state.enabled ? "settings.ambleTools.computerUse.on" : "settings.ambleTools.computerUse.off",
  );
}

function allowlistPlaceholderKey(platform?: string): string {
  switch (platform?.toLowerCase()) {
    case "win32":
    case "windows":
      return "settings.ambleTools.computerUse.allowlistPlaceholderWindows";
    case "darwin":
    case "macos":
      return "settings.ambleTools.computerUse.allowlistPlaceholder";
    default:
      return "settings.ambleTools.computerUse.allowlistPlaceholderOther";
  }
}
