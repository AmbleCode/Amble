import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { SettingsSection } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Switch } from "@/components/ui/switch";
import { getDesktopHost, type DesktopWorkComputerStatus } from "@/desktop/host";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { useHosts } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";

type WorkClass = "read" | "change" | "command";

/**
 * Settings row for each paired computer on this laptop: its own switch, its three saved
 * "don't ask again" classes, and anything currently running with Stop. Desktop only.
 */
export function WorkOnThisComputerSettingsSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const bridge = getDesktopHost()?.workOnThisComputer;
  const isLocal = useIsLocalDaemon(serverId);
  const hosts = useHosts();
  const pairedHosts = hosts.filter((host) => host.serverId !== serverId);
  const [statuses, setStatuses] = useState<Record<string, DesktopWorkComputerStatus>>({});
  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const hostKey = pairedHosts.map((host) => `${host.serverId}:${host.label ?? ""}`).join("|");

  useEffect(() => {
    if (!bridge || !isLocal) return;
    let cancelled = false;
    const apply = (status: DesktopWorkComputerStatus) => {
      if (cancelled) return;
      setStatuses((previous) => ({ ...previous, [status.serverId]: status }));
    };
    const off = bridge.onStatus(apply);
    for (const host of hosts) {
      if (host.serverId === serverId) continue;
      void bridge
        .status(host.serverId)
        .then(apply)
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      off();
    };
  }, [bridge, isLocal, serverId, hostKey, hosts]);

  const run = useCallback(
    async (target: string, action: () => Promise<DesktopWorkComputerStatus>) => {
      setErrors((previous) => ({ ...previous, [target]: false }));
      try {
        const next = await action();
        setStatuses((previous) => ({ ...previous, [next.serverId]: next }));
      } catch {
        setErrors((previous) => ({ ...previous, [target]: true }));
      }
    },
    [],
  );

  if (!bridge || !isLocal) return null;

  return (
    <SettingsSection title={t("workOnThisComputer.title")} testID="work-on-this-computer-settings">
      <Text style={settingsStyles.rowHint}>{t("workOnThisComputer.hint")}</Text>
      {pairedHosts.length === 0 ? (
        <View style={[settingsStyles.card, styles.spaced]}>
          <View style={settingsStyles.row}>
            <Text style={settingsStyles.rowHint}>{t("workOnThisComputer.noHosts")}</Text>
          </View>
        </View>
      ) : null}
      {pairedHosts.map((host) => {
        const status = statuses[host.serverId];
        const label = host.label?.trim() || host.serverId;
        const enabled = status?.enabled === true;
        const failed = errors[host.serverId] === true;
        return (
          <View
            key={host.serverId}
            style={[settingsStyles.card, styles.spaced]}
            testID={`work-on-this-computer-host-${host.serverId}`}
          >
            <View style={settingsStyles.row}>
              <View style={settingsStyles.rowContent}>
                <Text style={settingsStyles.rowTitle}>
                  {t("workOnThisComputer.hostSwitch", { computer: label })}
                </Text>
                <Text style={settingsStyles.rowHint}>
                  {t(enabled ? "workOnThisComputer.hostOn" : "workOnThisComputer.hostOff")}
                </Text>
                <Text style={settingsStyles.rowHint}>
                  {t("workOnThisComputer.terminalWarning")}
                </Text>
              </View>
              <Switch
                value={status ? enabled : null}
                disabled={!status}
                onValueChange={(value) =>
                  void run(host.serverId, () =>
                    bridge.setEnabled({ serverId: host.serverId, label, enabled: value }),
                  )
                }
                accessibilityLabel={t("workOnThisComputer.hostSwitch", { computer: label })}
                testID={`work-on-this-computer-switch-${host.serverId}`}
              />
            </View>
            {enabled && status
              ? (["read", "change", "command"] as const).map((klass) => (
                  <WorkClassRow
                    key={klass}
                    klass={klass}
                    checked={status.classes[klass]}
                    onToggle={(value) =>
                      void run(host.serverId, () =>
                        bridge.setClass({
                          serverId: host.serverId,
                          class: klass,
                          enabled: value,
                        }),
                      )
                    }
                  />
                ))
              : null}
            {enabled && status && status.agents.length > 0 ? (
              <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
                <View style={settingsStyles.rowContent}>
                  <Text style={settingsStyles.rowTitle}>{t("workOnThisComputer.agentsTitle")}</Text>
                  <Text style={settingsStyles.rowHint}>{t("workOnThisComputer.agentsHint")}</Text>
                </View>
              </View>
            ) : null}
            {enabled && status
              ? status.agents.map((agent) => {
                  const agentName = agent.label?.trim() || agent.agentId;
                  return (
                    <View
                      key={agent.agentId}
                      style={[settingsStyles.row, settingsStyles.rowBorder]}
                      testID={`work-on-this-computer-agent-${agent.agentId}`}
                    >
                      <View style={settingsStyles.rowContent}>
                        <Text style={settingsStyles.rowTitle}>{agentName}</Text>
                        <Text style={settingsStyles.rowHint}>
                          {t(`workOnThisComputer.agentModeHint.${agent.mode}`)}
                        </Text>
                      </View>
                      <SegmentedControl
                        size="sm"
                        value={agent.mode}
                        onValueChange={(mode) =>
                          void run(host.serverId, () =>
                            bridge.setAgentMode({
                              serverId: host.serverId,
                              agentId: agent.agentId,
                              mode,
                              label: agentName,
                            }),
                          )
                        }
                        options={[
                          {
                            value: "inherit",
                            label: t("workOnThisComputer.agentMode.ask"),
                            testID: `work-on-this-computer-agent-ask-${agent.agentId}`,
                          },
                          {
                            value: "allow",
                            label: t("workOnThisComputer.agentMode.allow"),
                            testID: `work-on-this-computer-agent-allow-${agent.agentId}`,
                          },
                          {
                            value: "deny",
                            label: t("workOnThisComputer.agentMode.block"),
                            testID: `work-on-this-computer-agent-deny-${agent.agentId}`,
                          },
                        ]}
                        testID={`work-on-this-computer-agent-mode-${agent.agentId}`}
                      />
                    </View>
                  );
                })
              : null}
            {enabled && status && status.active.length > 0 ? (
              <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
                <View style={settingsStyles.rowContent}>
                  <Text style={settingsStyles.rowTitle}>{t("workOnThisComputer.activeTitle")}</Text>
                  {status.active.map((operation) => (
                    <Text key={operation.operationId} style={settingsStyles.rowHint}>
                      {t("workOnThisComputer.activeBy", {
                        agent: operation.agentId ?? "An agent",
                        computer: operation.computerLabel,
                      })}
                      {`: ${operation.summary}`}
                    </Text>
                  ))}
                </View>
                <Button
                  variant="outline"
                  size="sm"
                  onPress={() => void run(host.serverId, () => bridge.stop(host.serverId))}
                  accessibilityLabel={t("workOnThisComputer.stop")}
                  testID={`work-on-this-computer-stop-${host.serverId}`}
                >
                  {t("workOnThisComputer.stop")}
                </Button>
              </View>
            ) : null}
            {failed ? (
              <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
                <Text style={settingsStyles.rowError} accessibilityRole="alert">
                  {t("workOnThisComputer.failed")}
                </Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </SettingsSection>
  );
}

function WorkClassRow({
  klass,
  checked,
  onToggle,
}: {
  klass: WorkClass;
  checked: boolean;
  onToggle: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  const label = t(
    klass === "read"
      ? "workOnThisComputer.classRead"
      : klass === "change"
        ? "workOnThisComputer.classChange"
        : "workOnThisComputer.classCommand",
  );
  return (
    <View style={[settingsStyles.row, settingsStyles.rowBorder]}>
      <View style={settingsStyles.rowContent}>
        <Text style={settingsStyles.rowTitle}>{label}</Text>
        {klass === "command" ? (
          <Text style={settingsStyles.rowHint}>{t("workOnThisComputer.classCommandHint")}</Text>
        ) : null}
      </View>
      <Switch
        value={checked}
        onValueChange={onToggle}
        accessibilityLabel={label}
        testID={`work-on-this-computer-class-${klass}`}
      />
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  spaced: { marginTop: theme.spacing[3] },
}));
