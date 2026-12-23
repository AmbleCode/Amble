import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import UserPlus from "lucide-react-native/icons/user-plus";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  useDropdownMenuClose,
} from "@/components/ui/dropdown-menu";
import { getClientPreviewBridge } from "@/features/mobile-viewer/client-preview";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { useWorkspace } from "@/stores/session-store-hooks";
import { usePreviewDefaultScript } from "@/features/app-development/app-preview";
import type { ShareAppTarget } from "./share-target";
import { useSharePreview } from "./share-preview";
import { ViewerScriptPicker } from "./viewer-script-picker";
import type { Theme } from "@/styles/theme";

const ThemedUserPlus = withUnistyles(UserPlus);
const mutedIconMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const inviteIcon = <ThemedUserPlus size={16} uniProps={mutedIconMapping} />;

interface ViewerAppData {
  targets: (ShareAppTarget & { available?: boolean })[];
  selected: string | null;
}

/**
 * With no saved viewer app, the menu shows the app the person already launches: this
 * device's saved default script, then the conventional preview names, then a sole script.
 * Nothing is saved until they pick an app, so existing viewers are not moved.
 */
function defaultViewerTarget(
  targets: ViewerAppData["targets"],
  savedScriptName: string | undefined,
): ShareAppTarget | null {
  const scripts = targets.filter((target) => !target.publishedBuild && target.available !== false);
  const byName = (name: string | undefined) =>
    name ? scripts.find((target) => target.scriptName === name) : undefined;
  for (const name of [savedScriptName, "preview", "mobile", "frontend", "web", "dev"]) {
    const match = byName(name);
    if (match) return match;
  }
  return scripts.length === 1 ? scripts[0] : null;
}

function useSelectedViewerTarget(
  serverId: string,
  workspaceId: string,
  data: ViewerAppData | null,
): ShareAppTarget | null {
  const workspace = useWorkspace(serverId, workspaceId);
  const { scriptName: savedDefault } = usePreviewDefaultScript(
    serverId,
    workspace?.projectId ?? null,
  );
  if (!data) return null;
  const chosen = data.targets.find((target) => target.scriptName === data.selected);
  if (chosen) return chosen;
  return data.selected === null ? defaultViewerTarget(data.targets, savedDefault) : null;
}

export function ViewerAppMenu(props: {
  serverId: string;
  workspaceId: string;
  onInvite?: () => void;
  sharedContent?: boolean;
}) {
  return <ViewerAppMenuOwner key={`${props.serverId}:${props.workspaceId}`} {...props} />;
}

function ViewerAppMenuOwner({
  serverId,
  workspaceId,
  onInvite,
  sharedContent,
}: {
  serverId: string;
  workspaceId: string;
  onInvite?: () => void;
  sharedContent?: boolean;
}) {
  const close = useDropdownMenuClose();
  const connected = useHostRuntimeIsConnected(serverId);
  const client = useHostRuntimeClient(serverId);
  const local = serverId === useLocalDaemonServerId();
  const remoteSelection = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.viewerAppSelection === true,
  );
  const buildVersions = useSessionStore(
    (state) => state.sessions[serverId]?.serverInfo?.features?.viewerAppBuildVersions === true,
  );
  const [data, setData] = useState<ViewerAppData | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [supported, setSupported] = useState(true);
  const [revision, setRevision] = useState(0);
  const alive = useRef(false);
  const lock = useRef(false);
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    alive.current = true;
    setSupported(true);
    setData(null);
    setError("");
    lock.current = false;
    setBusy(false);
    const bridge = getClientPreviewBridge();
    if (remoteSelection && client) {
      let current = true;
      void client
        .viewerApp({
          workspaceId,
          operation: "get",
          ...(buildVersions ? { includeBuildVersions: true as const } : {}),
        })
        .then((result) => {
          if (current) {
            setData({ targets: result.targets, selected: result.selected });
            setError("");
          }
          return undefined;
        })
        .catch(() => {
          if (current)
            setError(
              "Couldn’t load the app choice. Reconnect this computer and reopen the menu. (PREVIEW_HOST_UNAVAILABLE)",
            );
        });
      return () => {
        current = false;
        alive.current = false;
        generation.current += 1;
      };
    }
    if (!local || !bridge?.viewerApps || !bridge.selectViewerApp) {
      setSupported(false);
      return () => {
        alive.current = false;
        generation.current += 1;
      };
    }
    let current = true;
    void Promise.all([
      bridge.hostState({ includeBuildDownloads: true, includeBuildVersions: true }),
      bridge.viewerApps(),
    ])
      .then(([host, choices]) => {
        if (!current) return undefined;
        setData({
          targets: host.targets.filter((target) => target.workspaceId === workspaceId),
          selected:
            choices.selections.find((target) => target.workspaceId === workspaceId)?.scriptName ??
            null,
        });
        setError("");
        return undefined;
      })
      .catch(() => {
        if (current)
          setError(
            "Couldn’t load the app choice. Reconnect this computer and reopen the menu. (PREVIEW_HOST_UNAVAILABLE)",
          );
      });
    return () => {
      current = false;
      alive.current = false;
      generation.current += 1;
    };
  }, [workspaceId, revision, remoteSelection, buildVersions, client, local]);
  const selected = useSelectedViewerTarget(serverId, workspaceId, data);
  const includeVersions = remoteSelection ? buildVersions : local;
  const preview = useSharePreview({
    serverId,
    target: selected,
    generation: revision,
    active: !busy,
    connected,
    onOpened: close,
  });
  const isPreviewPending = preview.isPending;
  const choose = useCallback(
    async (target: ShareAppTarget) => {
      const bridge = getClientPreviewBridge();
      if (
        !alive.current ||
        lock.current ||
        isPreviewPending() ||
        !connected ||
        !data ||
        !((remoteSelection && client) || (local && bridge?.selectViewerApp))
      )
        return;
      lock.current = true;
      setBusy(true);
      setMessage("");
      const current = generation.current;
      const isCurrent = () => alive.current && current === generation.current;
      try {
        const input = {
          workspaceId,
          scriptName: target.scriptName,
          expectedScriptName: data.selected,
          ...(includeVersions ? { includeBuildVersions: true as const } : {}),
        };
        const result =
          remoteSelection && client
            ? {
                ...(await client.viewerApp({ ...input, operation: "select" })),
                changed: data.selected !== target.scriptName,
              }
            : await bridge!.selectViewerApp!(input);
        if (!isCurrent()) return;
        setData(
          "targets" in result
            ? { targets: result.targets, selected: result.selected }
            : { ...data, selected: target.scriptName },
        );
        setMessage(
          result.changed
            ? "App for viewers updated. Existing viewers reconnect to this app."
            : "Viewers already use this app.",
        );
      } catch {
        if (!isCurrent()) return;
        setMessage(
          "Couldn’t confirm the app choice. Reload the menu to check the host’s saved selection. (PREVIEW_TARGET_DENIED)",
        );
        setData(null);
        setRevision((value) => value + 1);
      } finally {
        if (isCurrent()) {
          lock.current = false;
          setBusy(false);
        }
      }
    },
    [
      connected,
      data,
      workspaceId,
      isPreviewPending,
      remoteSelection,
      includeVersions,
      client,
      local,
    ],
  );
  const invite = useCallback(() => {
    if (!lock.current && !isPreviewPending()) onInvite?.();
  }, [onInvite, isPreviewPending]);
  return (
    <>
      <ShareInviteAction
        available={Boolean(onInvite)}
        sharedContent={sharedContent}
        local={local}
        disabled={busy || preview.pending}
        onSelect={invite}
      />
      <DropdownMenuSeparator />
      <DropdownMenuLabel>App for viewers</DropdownMenuLabel>
      <MenuMessage>Changing this choice also moves existing viewers.</MenuMessage>
      {!supported ? (
        <MenuMessage>Update this computer to choose the app for existing viewers.</MenuMessage>
      ) : null}
      {supported && !data && !error ? <MenuMessage>Loading apps…</MenuMessage> : null}
      {error ? <MenuMessage>{error}</MenuMessage> : null}
      <ViewerAppList
        data={data}
        selected={selected}
        disabled={busy || preview.pending || !connected}
        choose={choose}
      />
      {!connected ? (
        <MenuMessage>Reconnect this computer to change or preview the app.</MenuMessage>
      ) : null}
      <DropdownMenuItem
        disabled={!selected || busy || preview.pending || !connected}
        onSelect={preview.open}
        closeOnSelect={false}
      >
        Preview selected app
      </DropdownMenuItem>
      {message || preview.message ? (
        <MenuMessage testID="viewer-app-choice-status">{message || preview.message}</MenuMessage>
      ) : null}
    </>
  );
}

function ShareInviteAction({
  available,
  local,
  disabled,
  onSelect,
  sharedContent,
}: {
  available: boolean;
  local: boolean;
  disabled: boolean;
  onSelect: () => void;
  sharedContent?: boolean;
}) {
  const { t } = useTranslation();
  if (available) {
    return (
      <DropdownMenuItem
        testID="viewer-app-invite"
        leading={inviteIcon}
        description={
          sharedContent
            ? undefined
            : disabled
              ? "Wait for the current change to finish."
              : "Create an invitation for someone."
        }
        onSelect={onSelect}
        disabled={disabled}
      >
        {sharedContent ? t("sharedContent.title") : "Share app…"}
      </DropdownMenuItem>
    );
  }
  return (
    <MenuMessage testID="viewer-app-invite-unavailable">
      {local
        ? "Invitations are created in the Amble desktop app."
        : "Invitations require Full Access and an updated host. Reconnect with Full Access, or update the computer running this project."}
    </MenuMessage>
  );
}

function ViewerAppList({
  data,
  selected,
  disabled,
  choose,
}: {
  data: ViewerAppData | null;
  selected: ShareAppTarget | null;
  disabled: boolean;
  choose(target: ShareAppTarget): Promise<void>;
}) {
  if (!data) return null;
  const scripts = data.targets.filter((target) => !target.publishedBuild);
  return (
    <>
      <ViewerAppGroup
        title="Built apps"
        hint="Recommended for faster viewing. Follow the latest app or keep a saved build."
        targets={data.targets.filter((target) => target.publishedBuild)}
        selectedScriptName={selected?.scriptName ?? data.selected}
        disabled={disabled}
        choose={choose}
      />
      {scripts.length > 0 ? (
        <View style={feedbackStyles.group}>
          <DropdownMenuLabel>Development preview</DropdownMenuLabel>
          <MenuMessage>Choose the service script to preview.</MenuMessage>
          <View style={feedbackStyles.container}>
            <ViewerScriptPicker
              targets={scripts}
              selectedScriptName={selected?.scriptName ?? data.selected}
              disabled={disabled}
              choose={choose}
            />
          </View>
        </View>
      ) : null}
      {data.targets.length === 0 ? (
        <MenuMessage>Prepare a preview or local web app in this workspace first.</MenuMessage>
      ) : null}
      {data.targets.some((target) => target.available === false) ? (
        <MenuMessage>Unavailable apps need to be built and started before selection.</MenuMessage>
      ) : null}
      {data.selected && !selected ? (
        <MenuMessage>
          The selected app is unavailable. Choose another app to restore viewing.
        </MenuMessage>
      ) : null}
    </>
  );
}

function ViewerAppGroup({
  title,
  hint,
  targets,
  selectedScriptName,
  disabled,
  choose,
}: {
  title: string;
  hint: string;
  targets: ViewerAppData["targets"];
  selectedScriptName: string | null;
  disabled: boolean;
  choose(target: ShareAppTarget): Promise<void>;
}) {
  if (!targets.length) return null;
  return (
    <View style={feedbackStyles.group}>
      <DropdownMenuLabel>{title}</DropdownMenuLabel>
      <MenuMessage>{hint}</MenuMessage>
      {targets.map((target) => (
        <ViewerAppChoice
          key={target.scriptName}
          target={target}
          selected={target.scriptName === selectedScriptName}
          disabled={disabled || target.available === false}
          choose={choose}
        />
      ))}
    </View>
  );
}

function ViewerAppChoice({
  target,
  selected,
  disabled,
  choose,
}: {
  target: ShareAppTarget;
  selected: boolean;
  disabled: boolean;
  choose(target: ShareAppTarget): Promise<void>;
}) {
  const onSelect = useCallback(() => {
    void choose(target);
  }, [choose, target]);
  return (
    <DropdownMenuItem
      selected={selected}
      showSelectedCheck
      disabled={disabled}
      onSelect={onSelect}
      closeOnSelect={false}
      labelNumberOfLines={0}
      description={choiceDescription(target)}
    >
      {target.buildVersion?.createdAt
        ? `${target.title} · ${new Date(target.buildVersion.createdAt).toLocaleString()}`
        : target.title}
    </DropdownMenuItem>
  );
}
function choiceDescription(target: ShareAppTarget): string {
  if (!target.publishedBuild) return `Run script: ${target.scriptName}`;
  if (target.buildVersion?.releaseId)
    return `Saved build ${target.buildVersion.releaseId.slice(0, 8)}`;
  return "Always use latest";
}
function MenuMessage({ children, testID }: { children: React.ReactNode; testID?: string }) {
  return (
    <View style={feedbackStyles.container} testID={testID}>
      <Text style={feedbackStyles.text} accessibilityLiveRegion="polite">
        {children}
      </Text>
    </View>
  );
}
const feedbackStyles = StyleSheet.create((theme) => ({
  container: { paddingHorizontal: theme.spacing[3], paddingVertical: theme.spacing[1] },
  group: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.md,
    marginVertical: theme.spacing[1],
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
