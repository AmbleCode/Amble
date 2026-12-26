import { useCallback, useEffect, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Network from "lucide-react-native/icons/network";
import { SettingsBlock, SettingsCard, SettingsRow, SettingsSection } from "@/components/settings";
import { SettingsServiceRow } from "@/components/settings/service-row";
import { SettingsSubpage, useSettingsSubpages } from "@/components/settings/subpage";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SelectField } from "@/components/ui/select-field";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { settingsStyles } from "@/styles/settings";
import type { Theme } from "@/styles/theme";
import { diagnosticSummary, toggleStatus } from "../status";

const PAGE = "a2a";
const ThemedNetwork = withUnistyles(Network);
const networkProps = (theme: Theme) => ({
  size: theme.iconSize.md,
  color: theme.colors.foreground,
});
const networkMark = <ThemedNetwork uniProps={networkProps} />;

interface A2AStatus {
  enabled: boolean;
  publicWebhookUrl?: string;
  routePath: string;
  peers: { peerId: string; name: string; projectId: string | null; tasksToday: number }[];
}

/** The A2A overview row and its detail page, or `null` when this computer has no A2A. */
export function useA2APeers(serverId: string | null) {
  const supported = useHostFeature(serverId, "a2aChannel");
  const client = useHostRuntimeClient(serverId ?? "");
  const online = useHostRuntimeIsConnected(serverId ?? "");
  const [status, setStatus] = useState<A2AStatus | null>(null);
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
  const view: PeersView = {
    status,
    online,
    busy,
    error,
    url,
    name,
    projectId,
    projects,
    options,
    token,
    setUrl,
    setName,
    setProjectId,
    save: (enabled) => void save(enabled),
    addPeer: () => void addPeer(),
    removePeer: (peerId) => void client.removeA2APeer(peerId).then(refresh),
    retry: () => void refresh(),
  };
  return { row: <PeersRow view={view} />, page: <PeersPage view={view} /> };
}

interface PeersView {
  status: A2AStatus | null;
  online: boolean;
  busy: boolean;
  error: string;
  url: string;
  name: string;
  projectId: string;
  projects: { id: string; name: string }[];
  options: { id: string; value: string; label: string }[];
  token: string;
  setUrl: (value: string) => void;
  setName: (value: string) => void;
  setProjectId: (value: string) => void;
  save: (enabled: boolean) => void;
  addPeer: () => void;
  removePeer: (peerId: string) => void;
  retry: () => void;
}

function PeersRow({ view }: { view: PeersView }) {
  const { t } = useTranslation();
  const { open } = useSettingsSubpages();
  const openPage = useCallback((row: View | null) => open(PAGE, { current: row }), [open]);
  const { status, online, error } = view;
  const hint = status
    ? [
        t("chatApps.peerCount", { count: status.peers.length }),
        t("chatApps.tasksToday", {
          count: status.peers.reduce((total, peer) => total + peer.tasksToday, 0),
        }),
      ].join(" · ")
    : t("chatApps.peersHint");
  return (
    <>
      <SettingsServiceRow
        title={t("chatApps.peersTitle")}
        mark={networkMark}
        hint={hint}
        status={toggleStatus(t, {
          enabled: status?.enabled,
          failed: Boolean(error),
          connected: online,
        })}
        onOpen={openPage}
        testID="chat-apps-a2a"
      />
      {error ? <PeersError view={view} summary /> : null}
    </>
  );
}

function PeersError({ view, summary }: { view: PeersView; summary?: boolean }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  return (
    <SettingsRow
      error={summary ? diagnosticSummary(view.error, t("chatApps.couldNotLoad")) : view.error}
    >
      <Button size={size} variant="outline" disabled={view.busy} onPress={view.retry}>
        {t("common.actions.retry")}
      </Button>
    </SettingsRow>
  );
}

function PeersPage({ view }: { view: PeersView }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { status, online, busy, error } = view;
  return (
    <SettingsSubpage id={PAGE} title={t("chatApps.peersTitle")}>
      <SettingsBlock>
        <SettingsCard>
          <SettingsRow
            label={t("chatApps.peersTitle")}
            stackOnCompact
            hint="Other agents send tasks to this computer over the A2A 1.0 protocol. Off until you add a peer and give it a token. Peers are tool-free unless you grant one project."
          >
            <Button
              variant="outline"
              size={size}
              disabled={!online || busy}
              onPress={() => view.save(!(status?.enabled ?? false))}
            >
              {status?.enabled ? "Turn off A2A" : "Turn on A2A"}
            </Button>
          </SettingsRow>
        </SettingsCard>
      </SettingsBlock>
      {status ? <PeersSetup view={view} status={status} /> : null}
      {error ? (
        <SettingsBlock>
          <SettingsCard>
            <PeersError view={view} />
          </SettingsCard>
        </SettingsBlock>
      ) : null}
    </SettingsSubpage>
  );
}

function PeersSetup({ view, status }: { view: PeersView; status: A2AStatus }) {
  const { t } = useTranslation();
  const size = useIsCompactFormFactor() ? "md" : "sm";
  const { busy, name, projectId, projects, token } = view;
  return (
    <>
      <SettingsSection title={t("chatApps.a2aAddress")}>
        <SettingsCard>
          <SettingsRow
            layout="stacked"
            hint={`Peers fetch ${status.routePath}/.well-known/agent-card.json and post JSON-RPC to ${status.routePath}.`}
          >
            <View style={styles.fields}>
              <Field label="Public HTTPS address">
                <FormTextInput
                  size={size}
                  initialValue={view.url}
                  onChangeText={view.setUrl}
                  accessibilityLabel="A2A public address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </Field>
              <Button size={size} disabled={busy} onPress={() => view.save(status.enabled)}>
                Save address
              </Button>
            </View>
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.agentPeers")}>
        <SettingsCard>
          {status.peers.length === 0 ? (
            <SettingsRow label={t("chatApps.noPeers")} hint={t("chatApps.noPeersHint")} />
          ) : null}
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
                onPress={() => view.removePeer(peer.peerId)}
              >
                Remove
              </Button>
            </SettingsRow>
          ))}
        </SettingsCard>
      </SettingsSection>
      <SettingsSection title={t("chatApps.addPeer")}>
        <SettingsCard>
          <View style={styles.form}>
            <Field
              label="Peer name"
              hint="Lowercase letters, numbers, dots, underscores or hyphens."
            >
              <FormTextInput
                size={size}
                initialValue={name}
                onChangeText={view.setName}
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
              options={view.options}
              onChange={view.setProjectId}
              disabled={busy}
              searchable
              placeholder="Select a project"
              emptyText="No projects on this computer"
            />
            <Button size={size} disabled={busy || name.trim() === ""} onPress={view.addPeer}>
              Create peer and show token once
            </Button>
            {token ? (
              <Text selectable style={settingsStyles.rowHint}>
                Token for this peer (shown once): {token}
              </Text>
            ) : null}
          </View>
        </SettingsCard>
      </SettingsSection>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  form: { padding: theme.spacing[4], gap: theme.spacing[3] },
  fields: { gap: theme.spacing[3] },
}));
