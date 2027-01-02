import { useTranslation } from "react-i18next";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View, type ViewStyle } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { OwnerLanState } from "@getpaseo/protocol/owner-lan";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { FormTextInput } from "@/components/ui/form-field";
import { restartDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { settingsStyles } from "@/styles/settings";
import { usePreviewLanSettings } from "./lan-settings";
import { useOwnerLanSettings } from "./owner-lan-settings";
import { OwnerLanPinPanel } from "./owner-lan-pin-panel";
import { SelfHostedRemoteLink } from "./self-hosted-link";
import { OwnerOverlayAdapterPicker } from "./owner-overlay-adapter";
import { NetworkChoiceList, networkKey } from "./network-choice-list";
import { StatusBadge } from "@/components/ui/status-badge";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { usePairDeviceServices } from "./services";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useAppVisible } from "@/hooks/use-app-visible";
import type { OwnerLanConfig } from "@getpaseo/protocol/owner-lan";

type LanModel = ReturnType<typeof usePreviewLanSettings>;
export type ConnectionSettingsModel = ReturnType<typeof useConnectionSettings>;

function ownerStatusReason(code: string | undefined): string {
  switch (code) {
    case "OWNER_LAN_DISCOVERY_DISABLED":
      return "LAN discovery is disabled for this host.";
    case "OWNER_LAN_NO_INTERFACE":
      return "no eligible local network address was found.";
    case "OWNER_LAN_FIREWALL":
      return "the host is blocked on the local network. Allow Amble through the operating system firewall.";
    case "OWNER_LAN_UNAVAILABLE":
      return "this host cannot listen on the selected address.";
    default:
      return "this host is not reachable on the local network.";
  }
}

function overlayReconnectStatus(overlay: {
  enabled?: boolean;
  active?: boolean;
  code?: string;
}): string {
  if (overlay.enabled !== true) return "Overlay reconnect is off.";
  if (overlay.active === true) return "Overlay reconnect is active.";
  if (overlay.code === "OWNER_OVERLAY_UNAVAILABLE")
    return "Overlay reconnect is unavailable. Make sure your VPN is connected on this computer, then restart the host.";
  if (overlay.code === "OWNER_OVERLAY_ADAPTER_UNAVAILABLE")
    return "Overlay reconnect is unavailable. The selected VPN adapter is not connected. Amble waits for it and does not use another one.";
  if (overlay.code === "OWNER_OVERLAY_NETWORK_OVERLAP")
    return "Overlay reconnect is unavailable. Another adapter on this computer uses the same addresses.";
  if (overlay.code === "OWNER_OVERLAY_ADAPTER_UNREADABLE")
    return "Overlay reconnect is unavailable. Choose the VPN adapter again.";
  return "Overlay reconnect is unavailable. Restart the host, then try again.";
}

function ownerStatus(state: OwnerLanState | null): string {
  if (!state) return "Checking local network status...";
  if (state.locked) return "Controlled by host launch settings.";
  const missing = missingSavedNetwork(state);
  if (missing)
    return `Saved ${missing.interfaceName} address ${missing.address} is unavailable. ${state.choices.length ? "Choose a current network address." : "Connect this computer to a local network, then refresh."}`;
  if (state.active) {
    const endpoint = state.effective
      ? ` on ${state.effective.interfaceName} (${state.effective.address}:${state.effective.port ?? 6792})`
      : "";
    return `On${endpoint}${state.defaulted ? " · On by default" : ""}`;
  }
  if (!state.saved.enabled) return "Off. Nearby devices cannot find this host.";
  return `Not advertising — ${ownerStatusReason(state.code)}`;
}

function missingSavedNetwork(state: OwnerLanState | null) {
  if (!state || state.locked || !state.saved.enabled || state.code !== "OWNER_LAN_UNAVAILABLE")
    return null;
  const saved = state.saved;
  return state.choices.some(
    (choice) => choice.interfaceName === saved.interfaceName && choice.address === saved.address,
  )
    ? null
    : saved;
}

export function useConnectionSettings() {
  const { t } = useTranslation();
  const services = usePairDeviceServices();
  const visible = usePanelVisible();
  const foreground = useAppVisible();
  const [working, setWorking] = useState(false);
  const preview = usePreviewLanSettings(working);
  const owner = useOwnerLanSettings(working);
  const [expanded, setExpanded] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    return () => {
      generation.current = current + 1;
      if (inFlight.current) {
        inFlight.current = false;
        setWorking(false);
        console.warn("[pair-device] PAIR_DEVICE_FAILED: connection settings interrupted");
        setMessage(t("deviceList.error.unconfirmed"));
      }
    };
  }, [services, visible, foreground, t]);
  const busy = working || preview.busy || owner.busy;
  const editable = [preview, owner].filter(
    (model) => model.supported && model.state && !model.state.locked,
  );
  const invalidateOwner = owner.invalidate;
  const invalidatePreview = preview.invalidate;
  const run = useCallback(
    async (action: (isCurrent: () => boolean) => Promise<void>) => {
      if (inFlight.current) return;
      inFlight.current = true;
      invalidateOwner();
      invalidatePreview();
      const current = generation.current;
      const isCurrent = () => generation.current === current;
      setWorking(true);
      setMessage("");
      try {
        await action(isCurrent);
      } catch {
        console.warn("[pair-device] PAIR_DEVICE_FAILED: connection settings");
        if (isCurrent())
          setMessage(
            t(services ? "deviceList.error.lanMaybeDisconnected" : "deviceList.error.lanFailed"),
          );
      } finally {
        if (isCurrent()) {
          inFlight.current = false;
          setWorking(false);
        }
      }
    },
    [services, invalidateOwner, invalidatePreview, t],
  );
  const refreshPreview = preview.refresh;
  const refreshOwner = owner.refresh;
  const refresh = useCallback(() => {
    void run(async () => {
      await Promise.all([refreshPreview(), refreshOwner()]);
    });
  }, [run, refreshPreview, refreshOwner]);
  const save = useCallback(() => {
    // Validate both drafts before the first write. Keep locked/unavailable listeners untouched.
    if (busy || !editable.length) return;
    for (const model of editable) {
      if (!model.enabled) continue;
      if (
        !model.state?.choices.some((item) => networkKey(item) === model.choice) ||
        !/^\d+$/.test(model.port) ||
        Number(model.port) < 1 ||
        Number(model.port) > 65535
      ) {
        setMessage("Select a current network address and ports from 1 to 65535.");
        setExpanded(true);
        return;
      }
    }
    if (
      preview.enabled &&
      owner.enabled &&
      preview.choice === owner.choice &&
      preview.port === owner.port
    ) {
      setMessage("App viewing and host access need different ports.");
      setExpanded(true);
      return;
    }
    void run(async (isCurrent) => {
      if (services) {
        const drafts: { owner?: OwnerLanConfig; preview?: OwnerLanConfig } = {};
        for (const model of editable) {
          const choice = model.state!.choices.find((item) => networkKey(item) === model.choice)!;
          drafts[model === owner ? "owner" : "preview"] = model.enabled
            ? { enabled: true, ...choice, port: Number(model.port) }
            : { enabled: false };
        }
        const result = await services.saveNetwork(drafts);
        if (!isCurrent()) return;
        owner.apply(result.owner);
        preview.apply(result.preview);
        setMessage("Network settings saved.");
        return;
      }
      for (const model of editable) {
        if (!isCurrent()) return;
        await model.save();
      }
    });
  }, [busy, editable, run, services, owner, preview]);
  const restart = useCallback(() => {
    void run(async (isCurrent) => {
      await (services ? services.restart() : restartDesktopDaemon());
      if (!isCurrent()) return;
      await Promise.all([refreshPreview(), refreshOwner()]);
      if (isCurrent()) setMessage("Host restarted.");
    });
  }, [run, refreshPreview, refreshOwner, services]);
  const toggleExpanded = useCallback(() => setExpanded((value) => !value), []);
  const revealNetwork = useCallback(() => setExpanded(true), []);
  const restartRequired = preview.state?.restartRequired || owner.state?.restartRequired;
  return {
    preview,
    owner,
    busy,
    refresh,
    save,
    restart,
    expanded,
    toggleExpanded,
    revealNetwork,
    restartRequired,
    message,
    canSave: editable.length > 0,
  };
}

export function ConnectionSettingsPanel() {
  const model = useConnectionSettings();
  const refreshAction = useMemo(() => <RefreshNetworkButton model={model} />, [model]);
  if (!model.preview.supported && !model.owner.supported) return null;
  return (
    <SettingsSection
      title="Local network"
      testID="connection-settings-panel"
      flush
      trailing={refreshAction}
    >
      <OwnerLanAccessCard model={model} />
      <AdvancedConnectionSettings model={model} style={settingsStyles.card} />
      <OwnerLanActions model={model} />
      <SelfHostedRemoteLink
        lead="Remote access without the relay:"
        testID="connection-settings-self-hosted-link"
      />
    </SettingsSection>
  );
}

/**
 * The same local network controls as the panel, without cards, for the "Ways to connect" row.
 * The VPN rows are drawn apart, under Remote, by `OverlayNetworkRows`.
 */
export function LocalNetworkRows({ model }: { model: ConnectionSettingsModel }) {
  return (
    <View testID="connection-settings-panel">
      <OwnerLanAccessCard model={model} flat />
      <AdvancedConnectionSettings model={model} style={settingsStyles.rowBorder} />
      <View style={styles.flatFooter}>
        <OwnerLanActions model={model} />
      </View>
    </View>
  );
}

export function RefreshNetworkButton({ model }: { model: ConnectionSettingsModel }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onPress={model.refresh}
      disabled={model.busy}
      accessibilityLabel="Refresh LAN settings"
    >
      Refresh
    </Button>
  );
}

function AdvancedConnectionSettings({
  model,
  style,
}: {
  model: ConnectionSettingsModel;
  style: ViewStyle;
}) {
  const { expanded, toggleExpanded } = model;
  const disclosureState = useMemo(() => ({ expanded }), [expanded]);
  const disclosureAction = useMemo(
    () => <Text style={styles.hint}>{expanded ? "Hide" : "Show"}</Text>,
    [expanded],
  );
  return (
    <View style={style}>
      <Button
        variant="ghost"
        onPress={toggleExpanded}
        accessibilityState={disclosureState}
        accessibilityLabel={
          expanded ? "Hide advanced connection settings" : "Advanced connection settings"
        }
        style={styles.disclosure}
        textStyle={styles.disclosureLabel}
        trailing={disclosureAction}
      >
        Advanced connection settings
      </Button>
      <View style={expanded ? styles.advancedBody : styles.hidden}>
        <ConnectionSettingsControls model={model} />
      </View>
    </View>
  );
}

function ownerBadgeLabel(state: OwnerLanState | null): string {
  if (!state) return "Checking...";
  if (state.locked) return "Managed";
  if (state.active) return "On";
  if (state.saved.enabled) return "Unavailable";
  return "Off";
}

function ownerBadgeVariant(state: OwnerLanState | null): "success" | "warning" | "muted" {
  if (state?.active) return "success";
  if (state?.saved.enabled) return "warning";
  return "muted";
}

/**
 * Always visible. Discovery is on by default, so an owner must be able to see
 * and revoke it without hunting through advanced settings.
 */
function OwnerLanAccessCard({
  model,
  flat = false,
}: {
  model: ConnectionSettingsModel;
  flat?: boolean;
}) {
  const { owner, busy } = model;
  if (!owner.supported) return null;
  const disabled = busy || !owner.state || owner.state.locked;
  return (
    <View style={flat ? undefined : settingsStyles.card} testID="owner-lan-access">
      <View style={settingsStyles.row}>
        <View style={settingsStyles.rowContent}>
          <View style={styles.titleRow}>
            <Text style={settingsStyles.rowTitle}>Nearby host access</Text>
            <StatusBadge
              size="xs"
              label={ownerBadgeLabel(owner.state)}
              variant={ownerBadgeVariant(owner.state)}
            />
          </View>
          <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
            {ownerStatus(owner.state)}
          </Text>
          {owner.state && owner.enabled !== owner.state.saved.enabled ? (
            <Text style={settingsStyles.rowHint}>
              {owner.enabled ? "Turns on when you save" : "Turns off when you save"}
            </Text>
          ) : null}
        </View>
        <Switch
          value={owner.enabled}
          onValueChange={owner.toggle}
          disabled={disabled}
          accessibilityLabel="Enable nearby full host access"
        />
      </View>
      {missingSavedNetwork(owner.state) && owner.state?.choices.length ? (
        <Button variant="ghost" size="sm" onPress={model.revealNetwork} disabled={busy}>
          Choose network address
        </Button>
      ) : null}
      {flat ? null : <OverlayNetworkRows model={model} />}
      {owner.state?.locked ? (
        <View style={[styles.choiceList, settingsStyles.rowBorder]}>
          <Text style={settingsStyles.rowHint}>
            Controlled by host launch settings. Remove the LAN environment override to edit here.
          </Text>
        </View>
      ) : null}
      {owner.state?.active ? (
        <View style={settingsStyles.rowBorder}>
          <OwnerLanPinPanel row />
        </View>
      ) : null}
    </View>
  );
}

/** The VPN (Tailscale and others) status, switch and adapter choice. */
export function OverlayNetworkRows({ model }: { model: ConnectionSettingsModel }) {
  const { owner, busy } = model;
  if (!owner.supported) return null;
  return (
    <>
      {owner.state?.overlay ? (
        <View style={[settingsStyles.row, settingsStyles.rowBorder]} testID="owner-overlay-network">
          <View style={settingsStyles.rowContent}>
            <Text style={settingsStyles.rowHint}>
              {owner.state.overlay.code === "OWNER_OVERLAY_ADAPTER_UNAVAILABLE"
                ? "Selected VPN adapter"
                : "Overlay network detected"}
              : {owner.state.overlay.interfaceName} · {owner.state.overlay.address}
            </Text>
            <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
              {overlayReconnectStatus(owner.state.overlay)}
            </Text>
            {owner.state.overlay.applied !== undefined &&
            owner.state.overlay.applied !== owner.state.overlay.enabled ? (
              <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
                Restart the host to apply this change.
              </Text>
            ) : null}
          </View>
          {owner.overlaySupported ? (
            <Switch
              value={owner.state.overlay.enabled === true}
              onValueChange={owner.setOverlayEnabled}
              disabled={busy || !owner.state}
              accessibilityLabel="Enable overlay reconnect"
            />
          ) : null}
        </View>
      ) : null}
      {owner.overlaySupported ? (
        <OwnerOverlayAdapterPicker disabled={busy || !owner.state} onSaved={owner.refresh} />
      ) : null}
    </>
  );
}

function canShareNetwork(
  owner: ReturnType<typeof useConnectionSettings>["owner"],
  preview: ReturnType<typeof useConnectionSettings>["preview"],
): boolean {
  return Boolean(
    owner.supported &&
    preview.supported &&
    owner.enabled &&
    preview.enabled &&
    owner.state &&
    preview.state &&
    !owner.state.locked &&
    !preview.state.locked &&
    owner.state.choices.length === preview.state.choices.length &&
    owner.state.choices.every((item) =>
      preview.state?.choices.some((choice) => networkKey(choice) === networkKey(item)),
    ),
  );
}

function ConnectionNetworkSettings({ model }: { model: ReturnType<typeof useConnectionSettings> }) {
  const { owner, preview, busy } = model;
  const [separate, setSeparate] = useState<boolean | null>(null);
  const shared = canShareNetwork(owner, preview);
  const savedTogether = sameSavedNetwork(owner, preview);
  const useSeparate = separate ?? !savedTogether;
  const toggleSeparate = useCallback(() => {
    if (useSeparate) preview.setChoice(owner.choice);
    setSeparate(!useSeparate);
  }, [useSeparate, preview, owner.choice]);
  const setOwnerChoice = owner.setChoice;
  const setPreviewChoice = preview.setChoice;
  const chooseShared = useCallback(
    (key: string) => {
      setOwnerChoice(key);
      setPreviewChoice(key);
    },
    [setOwnerChoice, setPreviewChoice],
  );
  return (
    <View style={styles.networkSection}>
      <View style={styles.networkHeader}>
        <Text style={styles.heading}>Network</Text>
        {shared ? (
          <Button variant="ghost" size="sm" onPress={toggleSeparate} disabled={busy}>
            {useSeparate ? "Use one network for both" : "Choose separate networks"}
          </Button>
        ) : null}
      </View>
      {shared && !useSeparate ? (
        <>
          <NetworkChoiceList
            choices={owner.state?.choices ?? []}
            selected={owner.choice}
            choose={chooseShared}
            disabled={busy}
            label="Host access and app viewing network"
          />
          <Text style={styles.hint}>Used by host access and app viewing</Text>
        </>
      ) : (
        <>
          {owner.supported && owner.enabled ? (
            <View>
              <Text style={styles.hint}>Host access</Text>
              <NetworkChoiceList
                choices={owner.state?.choices ?? []}
                selected={owner.choice}
                choose={owner.setChoice}
                disabled={busy || !owner.state || owner.state.locked}
                label="Host access network"
              />
            </View>
          ) : null}
          {preview.supported && preview.enabled ? (
            <View>
              <Text style={styles.hint}>App viewing</Text>
              <NetworkChoiceList
                choices={preview.state?.choices ?? []}
                selected={preview.choice}
                choose={preview.setChoice}
                disabled={busy || !preview.state || preview.state.locked}
                label="App viewing network"
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function sameSavedNetwork(
  owner: ReturnType<typeof useConnectionSettings>["owner"],
  preview: ReturnType<typeof useConnectionSettings>["preview"],
): boolean {
  if (owner.state?.saved.enabled && preview.state?.saved.enabled) {
    return networkKey(owner.state.saved) === networkKey(preview.state.saved);
  }
  return owner.choice === preview.choice;
}

function OwnerLanActions({ model }: { model: ReturnType<typeof useConnectionSettings> }) {
  const { owner, preview, busy, save, restart, restartRequired, canSave, message } = model;
  return (
    <View style={styles.footer}>
      <View style={styles.feedback} accessibilityLiveRegion="polite">
        {restartRequired ? (
          <Text style={styles.hint}>
            Restart required. Restarting interrupts active host connections. If you changed the
            local network address, new host verification QR scans are required.
          </Text>
        ) : null}
        {message ? <Text style={settingsStyles.rowError}>{message}</Text> : null}
        {owner.message ? <Text style={styles.hint}>Host access: {owner.message}</Text> : null}
        {preview.message ? <Text style={styles.hint}>App viewing: {preview.message}</Text> : null}
        <Text style={styles.hint}>
          Saving disconnects affected local connections. Enabling a network requires a host restart.
          Address changes require new invitations or host verification.
        </Text>
      </View>
      <View style={styles.footerActions}>
        {restartRequired ? (
          <Button variant="outline" onPress={restart} disabled={busy}>
            Restart host
          </Button>
        ) : null}
        <Button onPress={save} disabled={busy || !canSave} accessibilityLabel="Save LAN settings">
          Save
        </Button>
      </View>
    </View>
  );
}

function ConnectionSettingsControls({
  model,
}: {
  model: ReturnType<typeof useConnectionSettings>;
}) {
  const { preview, owner, busy } = model;
  return (
    <View style={styles.panel}>
      {preview.supported ? (
        <AccessOption
          model={preview}
          title="App viewing"
          label="Enable nearby app viewing"
          busy={busy}
        />
      ) : null}
      <ConnectionNetworkSettings model={model} />
      {(preview.enabled && !preview.state?.locked) || (owner.enabled && !owner.state?.locked) ? (
        <View style={styles.networkSection}>
          <Text style={styles.heading}>Ports</Text>
          <View style={styles.options}>
            {owner.enabled && !owner.state?.locked ? (
              <PortInput model={owner} label="Full Access LAN port" busy={busy} />
            ) : null}
            {preview.enabled && !preview.state?.locked ? (
              <PortInput model={preview} label="LAN preview port" busy={busy} />
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

function previewActivity(state: LanModel["state"]): string {
  if (!state) return "Unavailable";
  if (state.locked) return "Managed";
  return state.active ? "Active" : "Inactive";
}

function AccessOption({
  model,
  title,
  label,
  busy,
}: {
  model: LanModel;
  title: string;
  label: string;
  busy: boolean;
}) {
  if (!model.supported) return null;
  const activity = previewActivity(model.state);
  return (
    <View style={styles.accessRow}>
      <View style={settingsStyles.rowContent}>
        <View style={styles.titleRow}>
          <Text style={settingsStyles.rowTitle}>{title}</Text>
          <StatusBadge
            size="xs"
            label={activity}
            variant={model.state?.active ? "success" : "muted"}
          />
        </View>
        <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
          Shared apps only; each device keeps its approved access
        </Text>
        {model.state?.code ? (
          <Text style={settingsStyles.diagnosticCode}>{model.state.code}</Text>
        ) : null}
        {model.state?.locked ? (
          <Text style={settingsStyles.rowHint}>Controlled by host launch settings.</Text>
        ) : null}
      </View>
      <Switch
        value={model.enabled}
        onValueChange={model.toggle}
        disabled={busy || !model.state || model.state.locked}
        accessibilityLabel={label}
      />
    </View>
  );
}

function PortInput({ model, label, busy }: { model: LanModel; label: string; busy: boolean }) {
  const invalid = !/^\d+$/.test(model.port) || Number(model.port) < 1 || Number(model.port) > 65535;
  return (
    <View style={styles.option}>
      <Text style={styles.hint}>
        {" "}
        {label === "Full Access LAN port" ? "Host access" : "App viewing"}
      </Text>
      <FormTextInput
        ref={model.portInput}
        accessibilityLabel={label}
        initialValue={model.port}
        onChangeText={model.setPort}
        editable={!busy}
        keyboardType="number-pad"
        style={styles.input}
      />
      {invalid ? <Text style={settingsStyles.rowError}>Enter a port from 1 to 65535</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  flatFooter: { padding: theme.spacing[4] },
  titleRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: theme.spacing[2] },
  disclosure: { justifyContent: "flex-start", padding: theme.spacing[4] },
  disclosureLabel: {
    color: theme.colors.foreground,
    textAlign: "left",
    flexShrink: 1,
    flexGrow: 1,
  },
  advancedBody: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  accessRow: { flexDirection: "row", alignItems: "center", paddingVertical: theme.spacing[4] },
  networkSection: {
    gap: theme.spacing[2],
    paddingTop: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  networkHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[4],
    alignItems: "flex-start",
  },
  feedback: { flexGrow: 1, flexShrink: 1, flexBasis: 320, minWidth: 0, gap: theme.spacing[2] },
  footerActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginLeft: "auto",
  },
  panel: { gap: theme.spacing[3] },
  options: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[3] },
  option: { flexGrow: 1, flexBasis: 220, gap: theme.spacing[2], minWidth: 0 },
  heading: {
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.medium,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  choiceList: { gap: theme.spacing[2], padding: theme.spacing[4] },
  input: {
    color: theme.colors.foreground,
    padding: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
  },
}));
