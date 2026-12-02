import { useCallback, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { EditingTextInput as TextInput } from "@/components/ui/text-input";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { restartDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import type { PreviewLanState } from "@/features/mobile-viewer/client-preview";
import { usePairDeviceServices } from "./services";
import { useLanSettingsDraft } from "./use-lan-settings-draft";
import { lanUnavailableMessage, useLanStatusRefresh } from "./use-lan-status-refresh";

export function usePreviewLanSettings(paused = false) {
  const services = usePairDeviceServices();
  const bridge = services?.preview ?? getDesktopHost()?.clientPreview;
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
  } = useLanSettingsDraft<PreviewLanState>("6791");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  const operation = useRef(false);
  const unavailable = lanUnavailableMessage(Boolean(services), "PREVIEW_ACCESS_UNAVAILABLE");
  const invalidate = useCallback(() => {
    generation.current++;
  }, []);
  const read = useCallback(() => bridge?.lanState?.() ?? Promise.resolve(undefined), [bridge]);
  const applyRead = useCallback(
    (next: PreviewLanState) => {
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
        setMessage("Could not save LAN settings. PREVIEW_ACCESS_DENIED");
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
      if (generation.current === current)
        setMessage("Host restart failed. PREVIEW_HOST_UNAVAILABLE");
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
  const supported = Boolean(bridge?.lanState && bridge.saveLan);
  return {
    invalidate,
    apply,
    supported,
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
    portInput,
  };
}
export function PreviewLanSettingsPanel() {
  const model = usePreviewLanSettings();
  if (!model.supported) return null;
  return <LanSettingsView model={model} />;
}
function LanSettingsView({ model }: { model: ReturnType<typeof usePreviewLanSettings> }) {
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
    portInput,
  } = model;
  const toggleState = useMemo(() => ({ checked: enabled }), [enabled]);
  return (
    <View style={styles.panel}>
      <Text style={styles.text}>Nearby app viewing on this computer</Text>
      <Button onPress={refresh} disabled={busy}>
        Refresh LAN settings
      </Button>
      <Text style={styles.text}>
        Share approved apps over an encrypted local network connection without a cloud account.
        Choose the network connected to your phone.
      </Text>
      <Text style={styles.text}>
        Saving a change disconnects active LAN previews. Enabling a new selection requires a host
        restart.
      </Text>
      <Text style={styles.text} accessibilityLiveRegion="polite">
        {state?.active ? "LAN preview active" : "LAN preview inactive"}
        {state?.code ? ` · ${state.code}` : ""}
      </Text>
      {state?.locked ? (
        <Text style={styles.text}>
          Controlled by host launch settings. Remove the LAN environment override to edit here.
        </Text>
      ) : null}
      <Button
        onPress={toggle}
        disabled={!state || busy || state.locked}
        accessibilityLabel="Enable nearby app viewing"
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
              disabled={busy || state.locked}
            />
          ))}
          {state?.choices.length === 0 ? (
            <Text style={styles.text}>No eligible local network address is available.</Text>
          ) : null}
          <TextInput
            ref={portInput}
            accessibilityLabel="LAN preview port"
            initialValue={port}
            onChangeText={setPort}
            editable={!busy && !state?.locked}
            keyboardType="number-pad"
            style={styles.text}
          />
        </>
      ) : null}
      <Button onPress={save} disabled={!state || busy || state.locked}>
        Save LAN settings
      </Button>
      {state?.restartRequired ? (
        <>
          <Text style={styles.text}>
            Restart required. Restarting the host interrupts active connections. An address change
            requires new app invitations.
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
