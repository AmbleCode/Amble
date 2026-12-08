import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { SettingsCard, SettingsRow } from "@/components/settings";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";

export function A2ASection({ serverId }: { serverId: string | null }) {
  const supported = useHostFeature(serverId, "a2aChannel");
  const client = useHostRuntimeClient(serverId ?? "");
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const [status, setStatus] = useState<{
    enabled: boolean;
    publicWebhookUrl?: string;
    routePath: string;
    peers: { peerId: string; name: string; projectId: string | null; tasksToday: number }[];
  } | null>(null);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [projectId, setProjectId] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    setError("");
    try {
      const [listed, projectList] = await Promise.all([
        client.getA2AStatus(),
        client.listProjects(),
      ]);
      setStatus(listed);
      setUrl(listed.publicWebhookUrl ?? "");
      setProjects(
        projectList.projects.map((project) => ({
          id: project.projectId,
          name: project.projectCustomName ?? project.projectDisplayName,
        })),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load A2A.");
    } finally {
      setBusy(false);
    }
  }, [client]);

  useEffect(() => {
    if (supported && online) void refresh();
  }, [refresh, supported, online]);
  const options = useMemo(
    () => [
      { id: "none", value: "", label: "General chat (no project)" },
      ...projects.map((project) => ({ id: project.id, value: project.id, label: project.name })),
    ],
    [projects],
  );
  if (!supported || !client) return null;

  const save = async (enabled: boolean) => {
    setBusy(true);
    setError("");
    try {
      await client.configureA2A({
        enabled,
        ...(url.trim() ? { publicWebhookUrl: url.trim() } : {}),
      });
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save A2A.");
    } finally {
      setBusy(false);
    }
  };
  const addPeer = async () => {
    setBusy(true);
    setError("");
    setToken("");
    try {
      const created = await client.createA2APeer({
        name: name.trim().toLowerCase(),
        projectId: projectId || null,
        perMinute: 20,
        perDay: 200,
      });
      setToken(created.token);
      setName("");
      setProjectId("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this peer.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingsCard>
      <SettingsRow
        label="Agent peers (A2A)"
        stackOnCompact
        hint="Other agents send tasks to this computer over the A2A 1.0 protocol. Off until you add a peer and give it a token. Peers are tool-free unless you grant one project."
      >
        <Button
          variant="outline"
          size={size}
          disabled={!online || busy}
          onPress={() => void save(!(status?.enabled ?? false))}
        >
          {status?.enabled ? "Turn off A2A" : "Turn on A2A"}
        </Button>
      </SettingsRow>
      {status ? (
        <>
          <SettingsRow
            label="A2A address"
            stackOnCompact
            hint={`Peers fetch ${status.routePath}/.well-known/agent-card.json and post JSON-RPC to ${status.routePath}.`}
          >
            <Field label="Public HTTPS address">
              <FormTextInput
                size={size}
                initialValue={url}
                onChangeText={setUrl}
                accessibilityLabel="A2A public address"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Field>
            <Button size={size} disabled={busy} onPress={() => void save(status.enabled)}>
              Save address
            </Button>
          </SettingsRow>
          {status.peers.map((peer) => (
            <SettingsRow
              key={peer.peerId}
              label={`Peer ${peer.name}`}
              stackOnCompact
              hint={`${peer.projectId ? "Project work" : "General chat"} · ${peer.tasksToday} tasks today`}
            >
              <Button
                variant="outline"
                size={size}
                disabled={busy}
                onPress={() => {
                  void client.removeA2APeer(peer.peerId).then(refresh);
                }}
              >
                Remove
              </Button>
            </SettingsRow>
          ))}
          <View style={styles.form}>
            <Text style={settingsStyles.rowTitle}>Add an agent peer</Text>
            <Field
              label="Peer name"
              hint="Lowercase letters, numbers, dots, underscores or hyphens."
            >
              <FormTextInput
                size={size}
                initialValue={name}
                onChangeText={setName}
                accessibilityLabel="Peer name"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </Field>
            <SelectField
              label="Project grant"
              size={size}
              value={projectId}
              selectedDisplay={{
                label:
                  projectId === ""
                    ? "General chat (no project)"
                    : (projects.find((project) => project.id === projectId)?.name ?? "Select"),
              }}
              options={options}
              onChange={setProjectId}
              disabled={busy}
              searchable
              placeholder="Select a project"
              emptyText="No projects on this computer"
            />
            <Button
              size={size}
              disabled={busy || name.trim() === ""}
              onPress={() => void addPeer()}
            >
              Create peer and show token once
            </Button>
            {token ? (
              <Text selectable style={settingsStyles.rowHint}>
                Token for this peer (shown once): {token}
              </Text>
            ) : null}
          </View>
        </>
      ) : null}
      {error ? (
        <View style={styles.form}>
          <Text accessibilityRole="alert" style={settingsStyles.rowError}>
            {error}
          </Text>
          <Button size={size} variant="outline" disabled={busy} onPress={() => void refresh()}>
            Retry
          </Button>
        </View>
      ) : null}
    </SettingsCard>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
}));
