/* oxlint-disable react-perf/jsx-no-new-function-as-prop, complexity -- Dynamic workspace, session and terminal rows bind their own IDs; this screen composes several owner-gated states. */
import { isWireName, CONNECTED_CLI_TERMINAL_ORIGINS } from "@getpaseo/protocol/lyre-wire-names";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet } from "react-native-unistyles";
import type { ConnectedCliAgent } from "@getpaseo/protocol/connected-cli-agents";
import { DEFAULT_TERMINAL_PROFILES } from "@getpaseo/protocol/terminal-profiles";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useIsLocalDaemon } from "@/hooks/use-is-local-daemon";
import { ProviderSetupSheet } from "@/features/providers/provider-setup";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { buildHostWorkspaceOpenRoute } from "@/utils/host-routes";
import { projectCliCatalog, type ProjectCliTool } from "./catalog";
import { CliToolsCatalog } from "./tools-catalog";
import type { CliToolDraft } from "./tool-form-model";

type Discovery = Awaited<
  ReturnType<NonNullable<ReturnType<typeof useHostRuntimeClient>>["discoverCliAgents"]>
>;
const supported = new Set(["claude", "codex", "opencode", "pi"]);
const selectedRadioState = { selected: true } as const;
const unselectedRadioState = { selected: false } as const;

function unavailableKey(online: boolean, available: boolean): string {
  if (!online) return "settings.host.cliAgents.offline";
  if (!available) return "settings.host.cliAgents.unsupported";
  return "settings.host.cliAgents.ownerOnly";
}

function requestErrorCode(cause: unknown): string | null {
  return cause && typeof cause === "object" && "code" in cause && typeof cause.code === "string"
    ? cause.code
    : null;
}

function connectErrorKey(cause: unknown): string {
  switch (requestErrorCode(cause)) {
    case "CLI_AGENT_SESSION_MISSING":
      return "settings.host.cliAgents.connectSessionMissing";
    case "CLI_AGENT_ALREADY_CONNECTED":
      return "settings.host.cliAgents.connectAlreadyConnected";
    case "CLI_AGENT_ALREADY_MANAGED":
      return "settings.host.cliAgents.connectAlreadyManaged";
    case "CLI_AGENT_WORKSPACE_UNAVAILABLE":
      return "settings.host.cliAgents.connectWorkspaceUnavailable";
    case "CLI_AGENT_TERMINAL_MISSING":
      return "settings.host.cliAgents.terminalMissingError";
    default:
      return "settings.host.cliAgents.connectFailed";
  }
}

function knownLaunchErrorKey(code: string | null): string | null {
  switch (code) {
    case "CLI_AGENT_SUMMARY_REQUIRED":
      return "settings.host.cliAgents.launchSummaryRequired";
    case "CLI_AGENT_WORKSPACE_UNAVAILABLE":
      return "settings.host.cliAgents.connectWorkspaceUnavailable";
    case "CLI_AGENT_PROFILE_MISSING":
      return "settings.host.cliAgents.launchProfileMissing";
    case "CLI_AGENT_PROFILE_UNSUPPORTED":
      return "settings.host.cliAgents.launchProfileUnsupported";
    default:
      return null;
  }
}

function connectedStatus(
  entry: ConnectedCliAgent,
  online: boolean,
  t: (key: string) => string,
): string {
  if (!online) return t("settings.host.cliAgents.offlineStatus");
  if (entry.origin !== "discovered-session") {
    if (entry.status === "terminal-open") return t("settings.host.cliAgents.terminalOpen");
    if (entry.status === "terminal-exited") return t("settings.host.cliAgents.terminalExited");
    return t("settings.host.cliAgents.terminalMissing");
  }
  let key = "settings.host.cliAgents.sessionMissing";
  if (entry.status === "recent") key = "settings.host.cliAgents.recent";
  if (entry.status === "stale") key = "settings.host.cliAgents.stale";
  if (entry.status === "unavailable") key = "settings.host.cliAgents.providerUnavailable";
  const activity = entry.lastActivityAt
    ? ` · ${new Date(entry.lastActivityAt).toLocaleString()}`
    : "";
  return `${t(key)}${activity}`;
}
function directProvider(command: string): string | null {
  const base = command
    .split(/[\\/]/u)
    .pop()
    ?.replace(/\.(exe|cmd|bat)$/iu, "")
    .toLowerCase();
  return base && supported.has(base) ? base : null;
}

function shortContext(value: string | null | undefined): string | null {
  const firstLine = value?.replace(/\s+/gu, " ").trim();
  if (!firstLine) return null;
  return firstLine.length > 64 ? `${firstLine.slice(0, 63).trimEnd()}…` : firstLine;
}

function newLaunchRequestId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `cli-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

/** Host-owned, observation-only links; launching a terminal never imports its provider session. */
export function ConnectedCliAgentsSection({
  serverId,
  onAddProjectCli,
  hideToolActions = false,
}: {
  serverId: string;
  onAddProjectCli?: (draft?: CliToolDraft) => void;
  hideToolActions?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const client = useHostRuntimeClient(serverId);
  const online = useHostRuntimeIsConnected(serverId);
  const available = useHostFeature(serverId, "connectedCliAgents");
  const canInstallProvider = useHostFeature(serverId, "providerInstallation");
  const canManage = useSessionStore(
    (state) =>
      state.sessions[serverId]?.serverInfo?.permissions?.includes("daemon.manage") === true,
  );
  const localHost = useIsLocalDaemon(serverId);
  const workspacesMap = useSessionStore((state) => state.sessions[serverId]?.workspaces);
  const workspaces = useMemo(
    () => [...(workspacesMap?.values() ?? [])].filter((item) => !item.archivingAt),
    [workspacesMap],
  );
  const { config } = useDaemonConfig(serverId, ["terminalProfiles"]);
  const profiles = config?.terminalProfiles ?? DEFAULT_TERMINAL_PROFILES;
  const [mode, setMode] = useState<"connect" | "attach" | "start">("start");
  const [showAllProfiles, setShowAllProfiles] = useState(false);
  const [toolKey, setToolKey] = useState("");
  const [toolQuery, setToolQuery] = useState("");
  const [workspaceId, setWorkspaceId] = useState("");
  const [profileId, setProfileId] = useState("");
  const [sessionKey, setSessionKey] = useState("");
  const [terminalId, setTerminalId] = useState("");
  const [taskSummary, setTaskSummary] = useState("");
  const [entries, setEntries] = useState<ConnectedCliAgent[]>([]);
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [setupRequest, setSetupRequest] = useState<{ serverId: string; provider: string } | null>(
    null,
  );
  const summaryInput = useRef<EditingTextInputHandle>(null);
  const launchRequestRef = useRef<{ key: string; requestId: string } | null>(null);
  const operationRef = useRef(0);
  const selectionRef = useRef({ serverId, workspaceId });
  selectionRef.current = { serverId, workspaceId };

  useEffect(() => {
    if (!workspaces.some((item) => item.id === workspaceId)) setWorkspaceId("");
  }, [workspaces, workspaceId]);
  const tools = useMemo(() => projectCliCatalog(profiles, entries), [profiles, entries]);
  useEffect(() => {
    if (profileId && !profiles.some((item) => item.id === profileId)) setProfileId("");
  }, [profiles, profileId]);
  useEffect(() => {
    setSessionKey("");
    setTerminalId("");
    setDiscovery(null);
    if (!online || !available || !canManage || !client || !workspaceId) return;
    let current = true;
    void (async () => {
      try {
        const value = await client.discoverCliAgents(workspaceId);
        if (current) setDiscovery(value);
      } catch {
        if (current) setError(t("settings.host.cliAgents.discoveryFailed"));
      }
    })();
    return () => {
      current = false;
    };
  }, [available, canManage, client, online, t, workspaceId]);
  useEffect(() => {
    if (!online || !available || !canManage || !client) return;
    let current = true;
    void (async () => {
      try {
        const value = await client.listConnectedCliAgents();
        if (current) setEntries(value);
      } catch {
        if (current) setError(t("settings.host.cliAgents.listFailed"));
      }
    })();
    return () => {
      current = false;
    };
  }, [available, canManage, client, online, t]);
  useEffect(() => {
    operationRef.current += 1;
    setEntries([]);
    setTaskSummary("");
    setError(null);
    setDiscovery(null);
    setSetupRequest(null);
    setBusy(false);
    launchRequestRef.current = null;
  }, [serverId]);

  const refresh = useCallback(async () => {
    if (!client || busy) return;
    const isCurrent = () =>
      selectionRef.current.serverId === serverId &&
      selectionRef.current.workspaceId === workspaceId;
    const operation = ++operationRef.current;
    setBusy(true);
    setError(null);
    try {
      const [nextEntries, nextDiscovery] = await Promise.all([
        client.listConnectedCliAgents(),
        workspaceId ? client.discoverCliAgents(workspaceId) : Promise.resolve(null),
      ]);
      if (isCurrent()) {
        setEntries(nextEntries);
        if (nextDiscovery) setDiscovery(nextDiscovery);
      }
    } catch {
      if (isCurrent()) setError(t("settings.host.cliAgents.refreshFailed"));
    } finally {
      if (operationRef.current === operation) setBusy(false);
    }
  }, [busy, client, serverId, t, workspaceId]);

  const submit = useCallback(async () => {
    if (!client || busy || !workspaceId || !taskSummary.trim()) return;
    const isCurrent = () =>
      selectionRef.current.serverId === serverId &&
      selectionRef.current.workspaceId === workspaceId;
    const operation = ++operationRef.current;
    setBusy(true);
    setError(null);
    try {
      if (mode === "attach") {
        if (
          !terminalId ||
          !discovery?.terminals?.some((item) => item.id === terminalId && !item.connected)
        )
          return;
        const next = await client.attachCliTerminal({
          workspaceId,
          terminalId,
          taskSummary: taskSummary.trim(),
        });
        if (!isCurrent()) return;
        setEntries(next);
      } else if (mode === "start") {
        if (!profileId) return;
        const launchKey = JSON.stringify([serverId, workspaceId, profileId, taskSummary.trim()]);
        if (launchRequestRef.current?.key !== launchKey)
          launchRequestRef.current = { key: launchKey, requestId: newLaunchRequestId() };
        const previousTerminalIds = new Set(entries.map((item) => item.terminalId));
        const next = await client.startCliAgent(
          {
            workspaceId,
            profileId,
            taskSummary: taskSummary.trim(),
          },
          launchRequestRef.current.requestId,
        );
        if (!isCurrent()) return;
        launchRequestRef.current = null;
        setEntries(next);
        const created = next.find(
          (item) =>
            isWireName(CONNECTED_CLI_TERMINAL_ORIGINS, item.origin) &&
            item.terminalId &&
            !previousTerminalIds.has(item.terminalId) &&
            item.workspaceId === workspaceId,
        );
        if (created?.terminalId)
          router.push(
            buildHostWorkspaceOpenRoute(serverId, workspaceId, `terminal:${created.terminalId}`),
          );
      } else {
        const session = discovery?.sessions.find(
          (item) => `${item.provider}:${item.providerHandleId}` === sessionKey,
        );
        if (!session) return;
        const next = await client.connectCliAgent({
          workspaceId,
          provider: session.provider,
          providerHandleId: session.providerHandleId,
          taskSummary: taskSummary.trim(),
        });
        if (!isCurrent()) return;
        setEntries(next);
      }
      setTaskSummary("");
      summaryInput.current?.reset();
      void (async () => {
        try {
          const next = await client.discoverCliAgents(workspaceId);
          if (isCurrent()) setDiscovery(next);
        } catch {
          /* The next explicit refresh can retry discovery. */
        }
      })();
    } catch (cause) {
      if (!isCurrent()) return;
      if (mode === "start") {
        const code = requestErrorCode(cause);
        const knownErrorKey = knownLaunchErrorKey(code);
        if (code === "CLI_AGENT_BINARY_MISSING") {
          launchRequestRef.current = null;
          const profile = profiles.find((item) => item.id === profileId);
          const provider = profile ? directProvider(profile.command) : null;
          setError(
            t(
              provider
                ? localHost || canInstallProvider
                  ? "settings.host.cliAgents.installRequiredLocal"
                  : "settings.host.cliAgents.installRequiredRemote"
                : "settings.host.cliAgents.toolMissing",
            ),
          );
          if ((localHost || canInstallProvider) && provider)
            setSetupRequest({ serverId, provider });
        } else if (knownErrorKey) {
          launchRequestRef.current = null;
          setError(t(knownErrorKey));
        } else {
          try {
            setEntries(await client.listConnectedCliAgents());
          } catch {
            /* Keep the launch result unknown. */
          }
          setError(t("settings.host.cliAgents.launchUncertain"));
        }
      } else {
        setError(t(connectErrorKey(cause)));
      }
    } finally {
      if (operationRef.current === operation) setBusy(false);
    }
  }, [
    busy,
    canInstallProvider,
    client,
    discovery,
    entries,
    localHost,
    mode,
    profileId,
    profiles,
    router,
    serverId,
    sessionKey,
    terminalId,
    t,
    taskSummary,
    workspaceId,
  ]);

  const disconnect = useCallback(
    async (entry: ConnectedCliAgent) => {
      if (!client || busy) return;
      const isCurrent = () => selectionRef.current.serverId === serverId;
      const approved = await confirmDialog({
        title: t("settings.host.cliAgents.disconnectTitle"),
        message: t("settings.host.cliAgents.disconnectEffect", {
          task: entry.taskSummary,
          provider: entry.provider,
        }),
        confirmLabel: t("settings.host.cliAgents.disconnect"),
        destructive: false,
      });
      if (!approved || !isCurrent()) return;
      const operation = ++operationRef.current;
      setBusy(true);
      setError(null);
      try {
        const next = await client.disconnectCliAgent(entry.id);
        if (isCurrent()) setEntries(next);
      } catch {
        if (isCurrent()) setError(t("settings.host.cliAgents.disconnectFailed"));
      } finally {
        if (operationRef.current === operation) setBusy(false);
      }
    },
    [busy, client, serverId, t],
  );

  const selectedWorkspace = workspaces.find((item) => item.id === workspaceId);
  const selectedTool = tools.find((item) => item.key === toolKey);
  const searchTools = useCallback((value: string) => {
    setToolQuery(value);
    setToolKey("");
    setProfileId("");
  }, []);
  const chooseTool = useCallback((tool: ProjectCliTool) => {
    setToolKey(tool.key);
    setProfileId(tool.profiles[0]?.id ?? "");
  }, []);
  const eligibleSessions = discovery?.sessions.filter((item) => !item.connected) ?? [];
  return (
    <SettingsSection
      title={t("settings.host.cliAgents.title")}
      info={t("settings.host.cliAgents.intro")}
    >
      {!online || !available || !canManage ? (
        <Text style={styles.muted}>{t(unavailableKey(online, available))}</Text>
      ) : (
        <View style={styles.stack}>
          <View style={mode === "start" && !showAllProfiles ? undefined : styles.hidden}>
            <CliToolsCatalog
              key={serverId}
              serverId={serverId}
              tools={tools}
              selectedKey={toolKey}
              query={toolQuery}
              onSearch={searchTools}
              onChoose={chooseTool}
              onAdd={onAddProjectCli}
              hideActions={hideToolActions}
            />
          </View>
          <SettingsDisclosureRow
            title={t("settings.host.cliAgents.otherConnections")}
            description={t("settings.host.cliAgents.otherConnectionsHint")}
            testID="cli-other-connections"
          >
            <View style={styles.actions}>
              <Button
                size="sm"
                variant={mode === "start" && !showAllProfiles ? "secondary" : "outline"}
                onPress={() => {
                  setMode("start");
                  setShowAllProfiles(false);
                }}
              >
                {t("settings.host.cliAgents.browseTools")}
              </Button>
              <Button
                size="sm"
                variant={mode === "connect" ? "secondary" : "outline"}
                onPress={() => {
                  setMode("connect");
                  setShowAllProfiles(false);
                }}
              >
                {t("settings.host.cliAgents.connectExisting")}
              </Button>
              <Button
                size="sm"
                variant={mode === "attach" ? "secondary" : "outline"}
                onPress={() => {
                  setMode("attach");
                  setShowAllProfiles(false);
                }}
              >
                {t("settings.host.cliAgents.attachTerminal")}
              </Button>
              <Button
                size="sm"
                variant={mode === "start" && showAllProfiles ? "secondary" : "outline"}
                onPress={() => {
                  setMode("start");
                  setShowAllProfiles(true);
                  setProfileId("");
                  setToolKey("");
                }}
              >
                {t("settings.host.cliAgents.allProfiles")}
              </Button>
            </View>
          </SettingsDisclosureRow>
          {mode !== "start" || profileId ? (
            <>
              <Text style={styles.label}>{t("settings.host.cliAgents.workspace")}</Text>
              {workspaces.length === 0 ? (
                <Text style={styles.muted}>{t("settings.host.cliAgents.noWorkspace")}</Text>
              ) : null}
              <View style={styles.choices}>
                {workspaces.map((item) => (
                  <Pressable
                    key={item.id}
                    accessibilityRole="radio"
                    accessibilityState={
                      workspaceId === item.id ? selectedRadioState : unselectedRadioState
                    }
                    onPress={() => setWorkspaceId(item.id)}
                    style={[styles.choice, workspaceId === item.id && styles.selected]}
                  >
                    <Text style={styles.name}>
                      {item.projectDisplayName} · {item.title ?? item.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {selectedWorkspace ? (
                <Text style={styles.muted}>
                  {t("settings.host.cliAgents.scope", {
                    project: selectedWorkspace.projectDisplayName,
                    workspace: selectedWorkspace.title ?? selectedWorkspace.name,
                  })}
                </Text>
              ) : null}
            </>
          ) : null}
          {mode === "connect" ? (
            <>
              <Text style={styles.label}>{t("settings.host.cliAgents.detected")}</Text>
              <Text style={styles.muted}>{t("settings.host.cliAgents.discoveryHint")}</Text>
              {eligibleSessions.length === 0 ? (
                <Text style={styles.muted}>{t("settings.host.cliAgents.noneDetected")}</Text>
              ) : null}
              <View style={styles.sessionList}>
                {eligibleSessions.map((item) => {
                  const key = `${item.provider}:${item.providerHandleId}`;
                  return (
                    <Pressable
                      key={key}
                      accessibilityRole="radio"
                      accessibilityState={
                        sessionKey === key ? selectedRadioState : unselectedRadioState
                      }
                      onPress={() => setSessionKey(key)}
                      style={[styles.sessionChoice, sessionKey === key && styles.selected]}
                    >
                      <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
                        {item.provider} · {new Date(item.lastActivityAt).toLocaleString()}
                      </Text>
                      {shortContext(item.title) ? (
                        <Text style={styles.muted} numberOfLines={1} ellipsizeMode="tail">
                          {shortContext(item.title)}
                        </Text>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
              {discovery?.providerErrors.length ? (
                <Text style={styles.muted}>{t("settings.host.cliAgents.discoveryPartial")}</Text>
              ) : null}
            </>
          ) : mode === "attach" ? (
            <>
              <Text style={styles.label}>{t("settings.host.cliAgents.openTerminals")}</Text>
              <Text style={styles.muted}>{t("settings.host.cliAgents.terminalHint")}</Text>
              {discovery?.terminals?.filter((item) => !item.connected).length === 0 ? (
                <Text style={styles.muted}>{t("settings.host.cliAgents.noOpenTerminals")}</Text>
              ) : null}
              <View style={styles.sessionList}>
                {discovery?.terminals
                  ?.filter((item) => !item.connected)
                  .map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="radio"
                      accessibilityState={
                        terminalId === item.id ? selectedRadioState : unselectedRadioState
                      }
                      onPress={() => setTerminalId(item.id)}
                      style={[styles.sessionChoice, terminalId === item.id && styles.selected]}
                    >
                      <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
                        {item.name}
                      </Text>
                    </Pressable>
                  ))}
              </View>
            </>
          ) : (
            <>
              {showAllProfiles || (selectedTool?.profiles.length ?? 0) > 1 ? (
                <>
                  <Text style={styles.label}>{t("settings.host.cliAgents.profile")}</Text>
                  <Text style={styles.muted}>{t("settings.host.cliAgents.profileHint")}</Text>
                </>
              ) : null}
              {showAllProfiles && profiles.length === 0 ? (
                <Text style={styles.muted}>{t("settings.host.cliAgents.noProfile")}</Text>
              ) : null}
              {showAllProfiles || (selectedTool?.profiles.length ?? 0) > 1 ? (
                <View style={styles.choices}>
                  {(showAllProfiles ? profiles : (selectedTool?.profiles ?? [])).map((profile) => (
                    <Pressable
                      key={profile.id}
                      accessibilityRole="radio"
                      accessibilityState={
                        profileId === profile.id ? selectedRadioState : unselectedRadioState
                      }
                      onPress={() => setProfileId(profile.id)}
                      style={[styles.choice, profileId === profile.id && styles.selected]}
                    >
                      <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
                        {profile.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {(localHost || canInstallProvider) &&
              directProvider(profiles.find((item) => item.id === profileId)?.command ?? "") ? (
                <Button
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    const profile = profiles.find((item) => item.id === profileId);
                    const provider = profile ? directProvider(profile.command) : null;
                    setSetupRequest(provider ? { serverId, provider } : null);
                  }}
                >
                  {t("settings.host.cliAgents.setupProvider")}
                </Button>
              ) : null}
            </>
          )}
          {mode !== "start" || profileId ? (
            <>
              <Text style={styles.label}>{t("settings.host.cliAgents.summary")}</Text>
              <FormTextInput
                key={serverId}
                ref={summaryInput}
                initialValue={taskSummary}
                onChangeText={setTaskSummary}
                maxLength={240}
                placeholder={t("settings.host.cliAgents.summaryPlaceholder")}
                accessibilityLabel={t("settings.host.cliAgents.summaryInputLabel")}
                style={styles.input}
              />
              <Button
                size="sm"
                variant="default"
                onPress={() => void submit()}
                disabled={
                  busy ||
                  !workspaceId ||
                  !taskSummary.trim() ||
                  (mode === "connect" ? !sessionKey : mode === "attach" ? !terminalId : !profileId)
                }
              >
                {t(
                  mode === "start"
                    ? "settings.host.cliAgents.submitStart"
                    : mode === "attach"
                      ? "settings.host.cliAgents.submitAttach"
                      : "settings.host.cliAgents.submitConnect",
                )}
              </Button>
            </>
          ) : null}
        </View>
      )}
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      {canManage && available ? (
        <View style={styles.stack}>
          <View style={styles.workHeading}>
            <Text style={styles.label}>{t("settings.host.cliAgents.connected")}</Text>
            {online ? (
              <Button size="sm" variant="outline" onPress={() => void refresh()} disabled={busy}>
                {t("settings.host.cliAgents.refresh")}
              </Button>
            ) : null}
          </View>
          {!online && entries.length ? (
            <Text style={styles.muted}>{t("settings.host.cliAgents.offlineKnown")}</Text>
          ) : null}
          {entries.length === 0 ? (
            <Text style={styles.muted}>
              {t(
                online
                  ? "settings.host.cliAgents.noneConnected"
                  : "settings.host.cliAgents.offlineUnavailable",
              )}
            </Text>
          ) : null}
          {entries.map((item) => {
            const workspace = workspaces.find((value) => value.id === item.workspaceId);
            const status = connectedStatus(item, online, t);
            return (
              <View key={item.id} style={styles.entry}>
                <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
                  {item.provider} · {new Date(item.connectedAt).toLocaleString()}
                </Text>
                <Text style={styles.muted}>
                  {workspace?.projectDisplayName ?? item.projectId} ·{" "}
                  {workspace?.title ?? workspace?.name ?? item.workspaceId}
                </Text>
                <Text style={styles.muted} numberOfLines={1} ellipsizeMode="tail">
                  {shortContext(item.taskSummary)}
                </Text>
                <Text style={styles.muted}>{status}</Text>
                <View style={styles.actions}>
                  {online && item.terminalId && item.status === "terminal-open" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onPress={() =>
                        router.push(
                          buildHostWorkspaceOpenRoute(
                            serverId,
                            item.workspaceId,
                            `terminal:${item.terminalId}`,
                          ),
                        )
                      }
                    >
                      {t("settings.host.cliAgents.openTerminal")}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="outline"
                    onPress={() => void disconnect(item)}
                    disabled={busy || !online}
                  >
                    {t("settings.host.cliAgents.disconnect")}
                  </Button>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
      {online &&
      available &&
      canManage &&
      (localHost || canInstallProvider) &&
      setupRequest?.serverId === serverId ? (
        <ProviderSetupSheet
          serverId={serverId}
          provider={setupRequest.provider}
          onClose={() => setSetupRequest(null)}
        />
      ) : null}
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  hidden: { display: "none" },
  workHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  stack: { gap: theme.spacing[3] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  sessionList: { gap: theme.spacing[1] },
  sessionChoice: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[2],
  },
  choice: {
    minHeight: 44,
    flexGrow: 1,
    flexBasis: 220,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    gap: theme.spacing[1],
  },
  selected: { borderColor: theme.colors.foreground },
  entry: {
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing[3],
    gap: theme.spacing[2],
  },
  input: {
    minHeight: 44,
    color: theme.colors.foreground,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: theme.spacing[3],
  },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
  },
  label: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.semibold,
  },
  muted: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));
