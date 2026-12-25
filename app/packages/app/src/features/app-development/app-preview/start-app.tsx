import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import Play from "lucide-react-native/icons/play";
import { StyleSheet } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useHostFeature } from "@/runtime/host-features";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/ui/select-field";
import {
  useHostRuntimeClient,
  useHostRuntimeIsConnected,
  useHostRuntimeSnapshot,
} from "@/runtime/host-runtime";
import { useWorkspace } from "@/stores/session-store-hooks";
import { listPreviewServices, selectPreviewService } from "@/utils/preview-service-selection";
import { requirePreviewUrl } from "./preview-url";
import { openProjectSettings } from "@/navigation/settings-navigation";
import { buildWorkspaceTabPersistenceKey } from "@/workspace-tabs/model";
import { usePreviewDefaultScript, usePreviewDefaultScriptHydrated } from "./default-script";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { NotRunningGraphic } from "./not-running-graphic";
import { PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE, startProjectPreview } from "./startup";
import { revealPreviewTerminal } from "./terminal-placement";
import { StudioToolbar } from "./toolbar";

/** Companion services the ordinary app preview starts before its frontend. */
const COMPANION_SERVICES = new Set(["backend", "api", "server"]);

/**
 * Plain words for `startProjectPreview`'s progress. The raw status names the host's
 * script, so the person reads "Starting backend…" rather than a script name and
 * an ellipsis they cannot place.
 */
export function previewStartProgressLabel(status: string): string {
  const text = status.trim().replace(/[.…]+$/, "");
  if (/^still waiting/i.test(text)) return "Still waiting for the server to load up…";
  if (/^waiting/i.test(text)) return "Waiting for the app to respond…";
  const name = text.replace(/^starting\s+/i, "");
  if (COMPANION_SERVICES.has(name)) return "Starting backend…";
  return name ? `Starting ${name}…` : "Starting the app…";
}

/** The diagnostic code on its own line; the recovery sentence leads. */
export function splitPreviewStartError(message: string): { code: string | null; detail: string } {
  const text = message.trim();
  const match =
    /^([A-Z][A-Z0-9_]{3,})\s*:\s*(\S[\s\S]*)$/.exec(text) ??
    /^([A-Z][A-Z0-9_]{3,})\s+·\s+(\S[\s\S]*)$/.exec(text);
  return match ? { code: match[1], detail: match[2].trim() } : { code: null, detail: text };
}

type StartTitle =
  | "Starting preview…"
  | "Not connected"
  | "Stopped after inactivity"
  | "No preview script yet"
  | "Choose what to preview"
  | "Preview stopped";

function startTitle(input: {
  busy: boolean;
  connected: boolean;
  idleStopped: boolean;
  serviceCount: number;
  resolved: boolean;
}): StartTitle {
  if (input.busy) return "Starting preview…";
  if (!input.connected) return "Not connected";
  if (input.idleStopped) return "Stopped after inactivity";
  if (input.serviceCount === 0) return "No preview script yet";
  if (!input.resolved) return "Choose what to preview";
  return "Preview stopped";
}

function workspaceName(workspace: ReturnType<typeof useWorkspace>): string {
  if (!workspace) return "";
  return workspace.title || workspace.name || workspace.projectDisplayName || "";
}

/**
 * The Script side's start screen. It names what is stopped, lets the person pick
 * which app service runs and which one is the default for this project on this
 * device, and runs the ordinary `startProjectPreview` sequence.
 *
 * Opening a deferred preview waits here for an explicit Start preview. Callers
 * that opt into autoStart retain their one-shot guard across restores and stops.
 */
interface PreviewStartPanelProps {
  serverId: string;
  workspaceId: string;
  onStarted(url: string, scriptName: string): void;
  autoStart?: boolean;
  onAutoStartConsumed?(): void;
  idleStopped?: boolean;
  onShowNative?(): void;
  initialScriptName?: string;
  onServiceTerminalAvailable?(terminalId: string): void;
  /** Why the running preview could not be reached (for example a refused connection). */
  loadError?: string;
}

function usePreviewStartModel({
  serverId,
  workspaceId,
  onStarted,
  autoStart = false,
  onAutoStartConsumed,
  idleStopped = false,
  initialScriptName,
  onServiceTerminalAvailable,
  loadError = "",
}: PreviewStartPanelProps) {
  const compact = useIsCompactFormFactor();
  const visible = useRetainedPanelActive();
  const hydrated = usePreviewDefaultScriptHydrated();
  const client = useHostRuntimeClient(serverId);
  const perClientInstancesSupported = useHostFeature(serverId, "previewPerClientInstances");
  const connected = useHostRuntimeIsConnected(serverId);
  const snapshot = useHostRuntimeSnapshot(serverId);
  const workspace = useWorkspace(serverId, workspaceId);
  const {
    scriptName: defaultScriptName,
    setDefault,
    clearDefault: clearSavedDefault,
  } = usePreviewDefaultScript(serverId, workspace?.projectId ?? null);
  const [phase, setPhase] = useState<"idle" | "starting">("idle");
  const [startError, setError] = useState("");
  // A failed start keeps its own message; otherwise explain why the preview was not reachable.
  const error = startError || loadError;
  const [progress, setProgress] = useState("");
  const [chosenScript, setChosenScript] = useState<string | null>(null);
  const mounted = useRef(true);
  const attempt = useRef(0);
  const pending = useRef(false);
  const scopeKey = JSON.stringify([serverId, workspaceId, workspace?.projectId]);
  const currentScope = useRef(scopeKey);
  currentScope.current = scopeKey;
  const liveConnection = useRef({ client, connected });
  liveConnection.current = { client, connected };
  const autoStarted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    pending.current = false;
    autoStarted.current = false;
    setPhase("idle");
    setError("");
    setProgress("");
    setChosenScript(null);
    return () => {
      mounted.current = false;
      attempt.current += 1;
    };
  }, [scopeKey]);
  useEffect(() => {
    attempt.current += 1;
    pending.current = false;
    setPhase("idle");
    setProgress("");
  }, [client, connected]);
  const services = useMemo(
    () => listPreviewServices(workspace?.scripts ?? []),
    [workspace?.scripts],
  );
  const resolved = useMemo(
    () => selectPreviewService(workspace?.scripts ?? [], initialScriptName ?? defaultScriptName),
    [workspace?.scripts, defaultScriptName, initialScriptName],
  );
  // A draft choice the workspace still has wins; otherwise the device default and
  // the conventional names decide.
  const selected = useMemo(() => {
    const chosen = chosenScript
      ? services.find((script) => script.scriptName === chosenScript)
      : undefined;
    return chosen ?? resolved ?? null;
  }, [chosenScript, resolved, services]);
  const busy = phase === "starting";
  const canStart = Boolean(client && connected && selected && hydrated && !busy);
  const staleDefault =
    Boolean(defaultScriptName) && !services.some((s) => s.scriptName === defaultScriptName);

  const start = useCallback(async () => {
    if (!client || !connected || !selected || !hydrated || pending.current) return;
    const id = ++attempt.current;
    const isActive = () =>
      mounted.current &&
      attempt.current === id &&
      currentScope.current === scopeKey &&
      liveConnection.current.client === client &&
      liveConnection.current.connected;
    pending.current = true;
    if (!autoStarted.current) {
      autoStarted.current = true;
      onAutoStartConsumed?.();
    }
    if (!defaultScriptName) setDefault(selected.scriptName);
    setPhase("starting");
    setError("");
    setProgress("");
    try {
      if (selected.backendMode === "per-client") {
        if (!perClientInstancesSupported) throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
        // The pane opens the authenticated private viewer only after this explicit
        // action. Its host owner starts the private instance; never start a shared service.
        pending.current = false;
        setPhase("idle");
        onStarted("about:blank", selected.scriptName);
        return;
      }
      const preview = await startProjectPreview({
        client,
        workspaceId,
        scriptName: selected.scriptName,
        isActive,
        onServiceTerminalAvailable: (terminalId) => {
          if (!isActive() || compact || Platform.OS !== "web") return;
          // Retain pending terminal identity through the workspace's existing owner.
          onServiceTerminalAvailable?.(terminalId);
          if (!isActive()) return;
          revealPreviewTerminal({
            workspaceKey: buildWorkspaceTabPersistenceKey({ serverId, workspaceId }),
            terminalId,
            isCompact: compact,
          });
        },
        onStatus: (status) => {
          if (isActive()) setProgress(previewStartProgressLabel(status));
        },
      });
      if (!isActive()) return;
      if (!preview) {
        setPhase("idle");
        return;
      }
      const link = requirePreviewUrl({
        script: preview,
        activeConnection: snapshot?.activeConnection ?? null,
      });
      // The preview is up: leave the busy state before handing off, so the panel never
      // keeps saying "Starting preview…" if the parent keeps it mounted.
      pending.current = false;
      setPhase("idle");
      setProgress("");
      onStarted(link, selected.scriptName);
    } catch (failure) {
      if (!isActive()) return;
      setPhase("idle");
      setError(
        failure instanceof Error
          ? failure.message
          : "PREVIEW_START_FAILED: Unable to start the app.",
      );
    } finally {
      // Only a newer attempt or a cancel may keep this one's busy state; a connection or
      // scope change already resets it through its own effect.
      if (attempt.current === id) {
        pending.current = false;
        setPhase("idle");
        setProgress("");
      }
    }
  }, [
    client,
    compact,
    connected,
    defaultScriptName,
    hydrated,
    onAutoStartConsumed,
    onStarted,
    onServiceTerminalAvailable,
    perClientInstancesSupported,
    scopeKey,
    selected,
    serverId,
    setDefault,
    snapshot,
    workspaceId,
  ]);

  // The flag is consumed before the start runs. Without that order a restored tab
  // or a second mount would start the app the person just stopped.
  useEffect(() => {
    if (
      !autoStart ||
      autoStarted.current ||
      !visible ||
      idleStopped ||
      selected?.idleStopped ||
      !canStart ||
      !resolved ||
      chosenScript !== null ||
      selected?.backendMode === "per-client"
    )
      return;
    // Effect replay and a visibility change may withdraw this first render before startup.
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void start();
    });
    return () => {
      cancelled = true;
    };
  }, [autoStart, canStart, chosenScript, idleStopped, resolved, selected, start, visible]);

  const cancelStart = useCallback(() => {
    attempt.current += 1;
    pending.current = false;
    setPhase("idle");
    setProgress("");
  }, []);

  const title = startTitle({
    busy,
    connected,
    idleStopped: idleStopped || Boolean(selected?.idleStopped),
    serviceCount: services.length,
    resolved: Boolean(selected),
  });
  const scope = workspaceName(workspace);
  const support = previewScopeLine(scope, selected?.scriptName, services.length);
  const failure = splitPreviewStartError(error);
  const isDefault = Boolean(selected && selected.scriptName === defaultScriptName);
  const scriptOptions = useMemo(
    () =>
      services.map((script) => ({
        id: script.scriptName,
        value: script.scriptName,
        label: script.scriptName,
        description:
          [
            script.scriptName === defaultScriptName ? "Default" : null,
            script.lifecycle === "running" ? "Running" : null,
          ]
            .filter(Boolean)
            .join(" · ") || undefined,
      })),
    [defaultScriptName, services],
  );
  const selectedDisplay = useMemo(
    () => (selected ? { label: selected.scriptName } : null),
    [selected],
  );
  const clearDefault = useCallback(() => {
    if (selected) setChosenScript(selected.scriptName);
    clearSavedDefault();
  }, [clearSavedDefault, selected]);
  const makeDefault = useCallback(() => {
    if (!selected) return;
    setChosenScript(selected.scriptName);
    setDefault(selected.scriptName);
  }, [selected, setDefault]);
  const startPreview = useCallback(() => void start(), [start]);
  return {
    compact,
    title,
    support,
    staleDefault,
    defaultScriptName,
    services,
    selectedDisplay,
    setChosenScript,
    busy,
    scriptOptions,
    selected,
    isDefault,
    clearDefault,
    makeDefault,
    progress,
    canStart,
    startPreview,
    cancelStart,
    error,
    failure,
    workspace,
  };
}

export function PreviewStartPanel(props: PreviewStartPanelProps) {
  const model = usePreviewStartModel(props);
  const {
    compact,
    title,
    support,
    staleDefault,
    defaultScriptName,
    services,
    selectedDisplay,
    setChosenScript,
    busy,
    scriptOptions,
    selected,
    isDefault,
    clearDefault,
    makeDefault,
    progress,
    canStart,
    startPreview,
    cancelStart,
    error,
    failure,
    workspace,
  } = model;
  const openSettings = useCallback(() => {
    if (workspace?.projectId) openProjectSettings(props.serverId, workspace.projectId);
  }, [props.serverId, workspace]);
  return (
    <View style={styles.panel} testID="preview-start-panel">
      {/* The preview's actions belong to the tab, not to a running browser, so the start
          surface keeps the same rail its toolbar shows once the app is running. */}
      <StudioToolbar compact serviceScriptName={null} />
      <ScrollView style={styles.panel} contentContainerStyle={styles.body}>
        <View style={[styles.art, compact && styles.artCompact]} accessible={false}>
          <NotRunningGraphic />
        </View>
        <View style={styles.copy}>
          <Text accessibilityRole="header" style={styles.title}>
            {title}
          </Text>
          <Text accessibilityLiveRegion="polite" style={styles.note}>
            {support}
          </Text>
          {staleDefault ? (
            <Text style={styles.quiet}>
              {`Your default script “${defaultScriptName}” isn't in this project anymore.`}
            </Text>
          ) : null}
        </View>
        {services.length > 0 ? (
          <SelectField
            label="Script"
            options={scriptOptions}
            value={selected?.scriptName ?? null}
            selectedDisplay={selectedDisplay}
            onChange={setChosenScript}
            disabled={busy}
            placeholder="Choose a script"
            emptyText="No app services"
            size={compact ? "md" : "sm"}
            testID="preview-start-script"
            triggerTestID="preview-start-script-trigger"
          />
        ) : null}
        {selected ? (
          <ScriptDefaultControls
            compact={compact}
            isDefault={isDefault}
            clearDefault={clearDefault}
            makeDefault={makeDefault}
          />
        ) : null}
        {busy ? (
          <Text
            accessibilityLiveRegion="polite"
            style={styles.progress}
            testID="preview-start-progress"
          >
            {progress || "Starting the app…"}
          </Text>
        ) : null}
        {services.length > 0 ? (
          <Button
            size={compact ? "md" : "md"}
            variant="default"
            leftIcon={Play}
            disabled={!canStart}
            loading={busy}
            onPress={startPreview}
            accessibilityLabel="Start preview"
            testID="preview-start-app"
          >
            {busy ? "Starting preview…" : "Start preview"}
          </Button>
        ) : null}
        {busy ? (
          <Button
            accessibilityLabel="Cancel starting preview"
            onPress={cancelStart}
            size={compact ? "md" : "sm"}
            testID="preview-start-cancel"
            variant="outline"
          >
            Cancel
          </Button>
        ) : null}
        {error ? (
          <View style={styles.failure}>
            <Text accessibilityRole="alert" style={styles.error}>
              {failure.detail}
            </Text>
            {failure.code ? (
              <Text selectable style={styles.code} testID="preview-start-error-code">
                {failure.code}
              </Text>
            ) : null}
          </View>
        ) : null}
        {services.length === 0 ? (
          <EmptyPreviewActions
            compact={compact}
            projectId={workspace?.projectId ?? undefined}
            openSettings={openSettings}
            onShowNative={props.onShowNative}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

function previewScopeLine(scope: string, scriptName: string | undefined, count: number): string {
  if (scriptName)
    return scope ? `${scope} runs ${scriptName}.` : `${scriptName} is this project's app service.`;
  if (count) return "Several app services are declared. Choose the one to run.";
  return "Add a service script in Project settings to run this project here.";
}

function EmptyPreviewActions({
  compact,
  projectId,
  openSettings,
  onShowNative,
}: {
  compact: boolean;
  projectId?: string;
  openSettings(): void;
  onShowNative?(): void;
}) {
  return (
    <View style={styles.fallbackActions}>
      {projectId ? (
        <Button
          accessibilityLabel="Open Project settings"
          onPress={openSettings}
          size={compact ? "md" : "sm"}
          testID="preview-start-open-settings"
          variant="outline"
        >
          Open Project settings
        </Button>
      ) : null}
      {onShowNative ? (
        <Button
          accessibilityLabel="Show Native preview"
          onPress={onShowNative}
          size={compact ? "md" : "sm"}
          testID="preview-start-show-native"
          variant="secondary"
        >
          Show Native
        </Button>
      ) : null}
    </View>
  );
}

function ScriptDefaultControls({
  compact,
  isDefault,
  clearDefault,
  makeDefault,
}: {
  compact: boolean;
  isDefault: boolean;
  clearDefault(): void;
  makeDefault(): void;
}) {
  return (
    <View style={styles.defaultRow}>
      {isDefault ? (
        <>
          <Text style={styles.quiet}>Default for this project on this device</Text>
          <Button
            accessibilityLabel="Clear default script"
            onPress={clearDefault}
            size={compact ? "md" : "sm"}
            testID="preview-start-clear-default"
            variant="ghost"
          >
            Clear
          </Button>
        </>
      ) : (
        <Button
          accessibilityLabel="Make default script"
          onPress={makeDefault}
          size={compact ? "md" : "sm"}
          testID="preview-start-make-default"
          variant="ghost"
        >
          Make default
        </Button>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  panel: { flex: 1, minHeight: 0, width: "100%" },
  body: {
    flexGrow: 1,
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    alignItems: "stretch",
    justifyContent: "center",
    gap: theme.spacing[4],
    padding: theme.spacing[8],
  },
  art: { alignSelf: "center", width: "100%", maxWidth: 200, aspectRatio: 240 / 200 },
  artCompact: { maxWidth: 120 },
  copy: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.xl,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  note: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 20,
    textAlign: "center",
  },
  quiet: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  defaultRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
  progress: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  failure: { gap: theme.spacing[1] },
  error: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.sm,
    textAlign: "center",
  },
  code: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.code,
    textAlign: "center",
  },
  fallbackActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
  },
}));
