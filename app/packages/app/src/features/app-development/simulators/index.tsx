/** A computer's simulators and emulators in one list, each with On or Off. */
import type { NativeSimulator } from "@getpaseo/protocol/native-preview-control";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";

const REFRESH_MS = 5_000;
/** Idle devices shown before "Show all"; Xcode installs dozens. */
const IDLE_SHOWN = 6;

export function HostSimulatorsPage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "nativeSimulators");
  const [devices, setDevices] = useState<NativeSimulator[] | null>(null);
  const [problem, setProblem] = useState<"needsProject" | "loadFailed" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const request = useCallback(
    async (change?: { deviceId: string; power: "on" | "off" }) => {
      if (!client) return;
      try {
        // The preview channel is addressed by workspace; any one on this computer will do.
        const workspaces = await client.fetchWorkspaces({ page: { limit: 1 } });
        const workspaceId = workspaces.entries[0]?.id;
        if (!workspaceId) return setProblem("needsProject");
        const response = await client.nativePreview.control({
          workspaceId,
          action: change ? { kind: "simulator-power", ...change } : { kind: "simulators" },
        });
        if (!response.result.ok || !response.result.simulators) return setProblem("loadFailed");
        setDevices(response.result.simulators);
        setProblem(null);
      } catch {
        setProblem("loadFailed");
      }
    },
    [client],
  );

  const ready = connected && supported;
  useEffect(() => {
    if (!ready) return;
    void request();
    const timer = setInterval(() => void request(), REFRESH_MS);
    return () => clearInterval(timer);
  }, [ready, request]);

  const power = useCallback(
    (device: NativeSimulator) => {
      setBusy(device.id);
      void request({ deviceId: device.id, power: device.state === "off" ? "on" : "off" }).finally(
        () => setBusy(null),
      );
    },
    [request],
  );
  const retry = useCallback(() => void request(), [request]);
  const toggleAll = useCallback(() => setShowAll((value) => !value), []);

  if (!supported) return <Note text={t("simulators.needsUpdate")} />;
  const on = devices?.filter((device) => device.state !== "off") ?? [];
  const off = devices?.filter((device) => device.state === "off") ?? [];
  const shown = showAll ? off : off.slice(0, IDLE_SHOWN);

  const rows = (list: NativeSimulator[]) => (
    <SettingsCard>
      {list.map((device) => (
        <DeviceRow key={device.id} device={device} busy={busy !== null} onPower={power} />
      ))}
    </SettingsCard>
  );

  return (
    <View testID="host-simulators">
      <Note text={t("simulators.hint")} />
      {problem ? (
        <View style={settingsStyles.section}>
          <Note text={t(`simulators.${problem}`)} />
          <Button variant="secondary" size="sm" onPress={retry}>
            {t("simulators.retry")}
          </Button>
        </View>
      ) : null}
      {devices && !devices.length ? <Note text={t("simulators.none")} /> : null}
      {devices?.length ? (
        <SettingsSection title={`${t("simulators.onSection")} (${on.length})`}>
          {on.length ? rows(on) : <Note text={t("simulators.nothingOn")} />}
        </SettingsSection>
      ) : null}
      {off.length ? (
        <SettingsSection title={t("simulators.offSection")}>
          {rows(shown)}
          {off.length > IDLE_SHOWN ? (
            <Button variant="ghost" size="sm" onPress={toggleAll}>
              {showAll ? t("simulators.showFewer") : t("simulators.showAll", { count: off.length })}
            </Button>
          ) : null}
        </SettingsSection>
      ) : null}
    </View>
  );
}

function Note({ text }: { text: string }) {
  return <Text style={settingsStyles.rowHint}>{text}</Text>;
}

function DeviceRow({
  device,
  busy,
  onPower,
}: {
  device: NativeSimulator;
  busy: boolean;
  onPower: (device: NativeSimulator) => void;
}) {
  const { t } = useTranslation();
  const press = useCallback(() => onPower(device), [device, onPower]);
  const hint = [
    device.detail,
    device.preview ? t("simulators.preview") : null,
    device.state === "starting" ? t("simulators.starting") : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <SettingsRow label={device.name} hint={hint} testID={`simulator-${device.id}`}>
      <Button variant="secondary" size="sm" disabled={busy} onPress={press}>
        {device.state === "off" ? t("simulators.turnOn") : t("simulators.turnOff")}
      </Button>
    </SettingsRow>
  );
}
