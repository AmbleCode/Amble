import { OwnerLanPinPanel } from "./owner-lan-pin-panel";
import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { EditingTextInput as TextInput } from "@/components/ui/text-input";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { restartDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import type { OwnerLanState } from "@getpaseo/protocol/owner-lan";
import { usePairDeviceServices } from "./services";
import { useLanSettingsDraft } from "./use-lan-settings-draft";
import { lanUnavailableMessage, useLanStatusRefresh } from "./use-lan-status-refresh";

export function useOwnerLanSettings(paused = false) {
  const services = usePairDeviceServices();
  const bridge = services?.owner ?? getDesktopHost()?.remoteOwner;
  const {
    state,
    enabled,
    choice,
    port,
    portInput,
    apply,
    applyStatus,
    toggle,
    setChoice,
    setPort,
  } = useLanSettingsDraft<OwnerLanState>("6792");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  const operation = useRef(false);
  const unavailable = lanUnavailableMessage(Boolean(services), "OWNER_LAN_UNAVAILABLE");
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const read = useCallback(() => bridge?.lanState?.() ?? Promise.resolve(undefined), [bridge]);
  const applyRead = useCallback(
    (next: OwnerLanState) => {
      applyStatus(next);
      setMessage((previousMessage) => (previousMessage === unavailable ? "" : previousMessage));
    },
    [applyStatus, unavailable],
  );
  useLanStatusRefresh({
    read,
    apply: applyRead,
    generation,
    paused: busy || paused,
    onError: () => setMessage((previousMessage) => previousMessage || unavailable),
    onRetire: () => {
      generation.current++;
      operation.current = false;
      setBusy(false);
    },
  });
  const save = useCallback(async () => {
    if (!bridge?.saveLan || busy || operation.current || paused || state?.locked) return;
    const selected = state?.choices.find(
      (item) => JSON.stringify([item.interfaceName, item.address]) === choice,
    );
    if (enabled && (!selected || !/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
      setMessage("Select a current network address and a port from 1 to 65535.");
      return;
    }
    const current = ++generation.current;
    operation.current = true;
    setBusy(true);
    try {
      const next = await bridge.saveLan(
        enabled && selected
          ? { enabled: true, ...selected, port: Number(port) }
          : { enabled: false },
      );
      if (generation.current === current) {
        apply(next);
        setMessage("LAN settings saved.");
      }
    } catch {
      if (generation.current === current)
        setMessage("Could not save LAN settings. OWNER_LAN_DENIED");
    } finally {
      if (generation.current === current) {
        operation.current = false;
        setBusy(false);
      }
    }
  }, [bridge, busy, paused, state, choice, enabled, port, apply]);
  const restart = useCallback(async () => {
    if (busy || operation.current || paused) return;
    const current = ++generation.current;
    operation.current = true;
    setBusy(true);
    try {
      await (services ? services.restart() : restartDesktopDaemon());
      const next = await bridge?.lanState?.();
      if (generation.current === current && next) {
        apply(next);
        setMessage("Host restarted.");
      }
    } catch {
      if (generation.current === current) setMessage("Host restart failed. OWNER_LAN_UNAVAILABLE");
    } finally {
      if (generation.current === current) {
        operation.current = false;
        setBusy(false);
      }
    }
  }, [bridge, busy, paused, apply, services]);
  const refresh = useCallback(async () => {
    if (busy || operation.current || paused) return;
    const current = ++generation.current;
    operation.current = true;
    setBusy(true);
    try {
      const next = await bridge?.lanState?.();
      if (generation.current === current && next) {
        applyStatus(next);
        setMessage("");
      }
    } catch {
      if (generation.current === current) setMessage(unavailable);
    } finally {
      if (generation.current === current) {
        operation.current = false;
        setBusy(false);
      }
    }
  }, [bridge, busy, paused, applyStatus, unavailable]);
  const saveOverlay = useCallback(
    async (nextEnabled: boolean) => {
      if (!bridge?.saveOverlay || busy || operation.current || paused) return;
      const current = ++generation.current;
      operation.current = true;
      setBusy(true);
      try {
        const next = await bridge.saveOverlay({ enabled: nextEnabled });
        if (generation.current === current) {
          applyStatus(next);
          setMessage("Overlay reconnect settings saved.");
        }
      } catch {
        if (generation.current === current)
          setMessage(
            "Could not save overlay reconnect settings. Try again. (OWNER_OVERLAY_DENIED)",
          );
      } finally {
        if (generation.current === current) {
          operation.current = false;
          setBusy(false);
        }
      }
    },
    [bridge, busy, paused, applyStatus],
  );
  const setOverlayEnabled = useCallback((value: boolean) => void saveOverlay(value), [saveOverlay]);
  const supported = Boolean(bridge?.lanState && bridge.saveLan);
  return {
    invalidate,
    apply,
    portInput,
    supported,
    overlaySupported: Boolean(bridge?.saveOverlay),
    setOverlayEnabled,
    state,
    enabled,
    choice,
    port,
    busy,
    message,
    toggle,
    save,
    restart,
    refresh,
    setChoice,
    setPort,
  };
}
export function OwnerLanSettingsPanel() {
  const model = useOwnerLanSettings();
  if (!model.supported) return null;
  return <LanSettingsView model={model} />;
}
function LanSettingsView({ model }: { model: ReturnType<typeof useOwnerLanSettings> }) {
  const {
    state,
    enabled,
    choice,
    port,
    busy,
    message,
    toggle,
    save,
    restart,
    refresh,
    setChoice,
    setPort,
  } = model;
  const toggleState = useMemo(() => ({ checked: enabled }), [enabled]);
  const disabled = busy || !state || state.locked;
  return (
    <View style={styles.panel}>
      <Text style={styles.text}>Nearby full host access</Text>
      {state?.active ? <OwnerLanPinPanel /> : null}
      <Button onPress={refresh} disabled={busy}>
        Refresh LAN settings
      </Button>
      <Text style={styles.text}>
        Allow explicitly paired devices to control this host over an encrypted local connection.
        Choose the network connected to your phone.
      </Text>
      <Text style={styles.text}>
        Saving a change disconnects active Full Access connections. Enabling a new selection
        requires a host restart.
      </Text>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {state?.active ? "Full Access LAN active" : "Full Access LAN inactive"}
        {state?.code ? ` · ${state.code}` : ""}
      </Text>
      {state?.locked ? (
        <Text style={styles.text}>
          Controlled by host launch settings. Remove the LAN environment override to edit here.
        </Text>
      ) : null}
      <Button
        onPress={toggle}
        disabled={disabled}
        accessibilityLabel="Enable nearby full host access"
        accessibilityRole="switch"
        accessibilityState={toggleState}
      >
        {" "}
        {enabled ? "Enabled" : "Disabled"}{" "}
      </Button>
      {enabled ? (
        <>
          {state?.choices.map((item) => (
            <NetworkChoice
              key={JSON.stringify([item.interfaceName, item.address])}
              item={item}
              selected={choice}
              choose={setChoice}
              disabled={disabled}
            />
          ))}
          {state?.choices.length === 0 ? (
            <Text style={styles.text}>No eligible local network address is available.</Text>
          ) : null}
          <TextInput
            ref={model.portInput}
            accessibilityLabel="Full Access LAN port"
            initialValue={port}
            onChangeText={setPort}
            editable={!disabled}
            keyboardType="number-pad"
            style={styles.text}
          />
        </>
      ) : null}
      <Button onPress={save} disabled={disabled}>
        Save LAN settings
      </Button>
      {state?.restartRequired ? (
        <>
          <Text style={styles.text}>
            Restart required. Restarting the host interrupts active connections. An address change
            requires new host verification QR scans.
          </Text>
          <Button onPress={restart} disabled={busy}>
            Restart host
          </Button>
        </>
      ) : null}
      <Text accessibilityLiveRegion="polite" style={styles.text}>
        {message}
      </Text>
    </View>
  );
}
function NetworkChoice({
  item,
  selected,
  choose,
  disabled,
}: {
  item: { interfaceName: string; address: string };
  selected: string;
  choose(value: string): void;
  disabled: boolean;
}) {
  const key = JSON.stringify([item.interfaceName, item.address]);
  const select = useCallback(() => choose(key), [choose, key]);
  const accessibilityState = useMemo(() => ({ checked: selected === key }), [selected, key]);
  return (
    <Button
      onPress={select}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
    >
      {item.interfaceName} · {item.address}
      {selected === key ? " · Selected" : ""}
    </Button>
  );
}
const styles = StyleSheet.create((theme) => ({
  panel: { gap: 10 },
  text: { color: theme.colors.foreground },
}));
