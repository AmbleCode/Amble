import { useCallback, useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import { isNative } from "@/constants/platform";
import Check from "lucide-react-native/icons/check";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Play from "lucide-react-native/icons/play";
import WandSparkles from "lucide-react-native/icons/wand-sparkles";
import type { LucideIcon } from "lucide-react-native";
import { Text, View, type GestureResponderEvent } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { Button } from "@/components/ui/button";
import { controlIconSize, createControlGeometry } from "@/components/ui/control-geometry";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuItem,
  useDropdownMenuClose,
} from "@/components/ui/dropdown-menu";
import { buildScriptFixPrompt } from "@/features/diagnostics/script-diagnostics";
import { WorkspaceOpenAppMenuItem } from "@/features/navigation/product-navigation";
import { useAppDiagnosis } from "./diagnosis";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useToast } from "@/contexts/toast-context";
import type { Theme } from "@/styles/theme";
import { useHostRuntimeClient, useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { useHostFeature } from "@/runtime/host-features";
import { useWorkspace } from "@/stores/session-store-hooks";
import { openRemotePreview } from "@/features/mobile-viewer/client-preview";
import {
  isPerClientPreview,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE,
  prepareProjectPreview,
  selectPreviewService,
  startProjectPreview,
} from "./startup";
import { describeMobilePreviewLaunchError } from "./launch-error";
import { usePreviewDefaultScript } from "./default-script";

type MobileDevelopmentPhase = "idle" | "preparing" | "starting" | "opening" | "ready" | "error";
const OFFLINE_PREVIEW_MESSAGE =
  "Unable to open the app preview. This computer is offline. Reconnect and retry.";

const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const destructiveColorMapping = (theme: Theme) => ({
  color: theme.colors.destructiveForeground,
});
const ThemedSpinner = withUnistyles(LoadingSpinner);
const ThemedCheck = withUnistyles(Check);
const ThemedWandSparkles = withUnistyles(WandSparkles);

function phaseLabel(phase: MobileDevelopmentPhase, hasService: boolean): string {
  switch (phase) {
    case "preparing":
      return "Preparing directory…";
    case "starting":
      return "Starting preview…";
    case "opening":
      return "Opening app…";
    case "ready":
      return "Open app";
    case "error":
      return "Retry app preview";
    default:
      return hasService ? "Open app" : "Prepare app";
  }
}

function phaseIcon(phase: MobileDevelopmentPhase): LucideIcon {
  if (phase === "error") return CircleAlert;
  return Play;
}

function selectPreviewChoices(
  scripts: readonly WorkspaceScriptPayload[],
  savedDefault?: string,
): WorkspaceScriptPayload[] {
  const services = scripts.filter((script) => script.type === "service");
  const preferred = selectPreviewService(scripts, savedDefault);
  if (!preferred) return services;
  return [preferred, ...services.filter((script) => script.scriptName !== preferred.scriptName)];
}

export function MobileDevelopmentIndicator({
  serverId,
  workspaceId,
  onPreviewTerminalAvailable,
}: {
  serverId: string;
  workspaceId: string;
  onPreviewTerminalAvailable?(terminalId: string): void;
}) {
  if (!isNative) return null;
  return (
    <MobileDevelopmentIndicatorNative
      serverId={serverId}
      workspaceId={workspaceId}
      onPreviewTerminalAvailable={onPreviewTerminalAvailable}
    />
  );
}

export function MobileDevelopmentIndicatorNative({
  serverId,
  workspaceId,
  onPreviewTerminalAvailable,
}: {
  serverId: string;
  workspaceId: string;
  onPreviewTerminalAvailable?(terminalId: string): void;
}) {
  const workspace = useWorkspace(serverId, workspaceId);
  const { scriptName: savedDefault, setDefault } = usePreviewDefaultScript(
    serverId,
    workspace?.projectId ?? null,
  );
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeIsConnected(serverId);
  const toast = useToast();
  const perClientInstancesSupported = useHostFeature(serverId, "previewPerClientInstances");
  const { send: sendScriptFixRequest, pending: fixPending } = useAppDiagnosis({
    serverId,
    workspaceId,
  });
  const [phase, setPhase] = useState<MobileDevelopmentPhase>("idle");
  const [status, setStatus] = useState("");
  const [selectedName, setSelectedName] = useState<string | undefined>(undefined);
  const generation = useRef(0);
  const choices = useMemo(
    () => selectPreviewChoices(workspace?.scripts ?? [], savedDefault),
    [workspace?.scripts, savedDefault],
  );
  const hasService = choices.length > 0;
  const activeName = selectedName ?? choices[0]?.scriptName;
  const busy = phase === "preparing" || phase === "starting" || phase === "opening";
  const disabled = !client || !connected || !workspace || busy;
  const label = phaseLabel(phase, hasService);
  const Icon = phaseIcon(phase);
  const ThemedIcon = useMemo(() => withUnistyles(Icon), [Icon]);

  useEffect(() => {
    generation.current += 1;
    setPhase("idle");
    setStatus("");
    setSelectedName(undefined);
    return () => {
      generation.current += 1;
    };
  }, [serverId, workspaceId]);

  useEffect(() => {
    generation.current += 1;
    if (!connected) {
      setPhase("error");
      setStatus(OFFLINE_PREVIEW_MESSAGE);
    } else {
      setPhase("idle");
      setStatus("");
    }
  }, [client, connected]);

  const run = useCallback(
    async (scriptName?: string) => {
      if (busy || !client || !connected || !workspace) return;
      const attempt = ++generation.current;
      const isActive = () => generation.current === attempt;
      if (scriptName) {
        setSelectedName(scriptName);
        if (
          workspace.scripts.some(
            (script) => script.type === "service" && script.scriptName === scriptName,
          )
        ) {
          setDefault(scriptName);
        }
      }
      try {
        let target = scriptName;
        if (!target) {
          setPhase("preparing");
          setStatus("Preparing app preview...");
          const prepared = await prepareProjectPreview({
            client,
            repoRoot: workspace.projectRootPath ?? workspace.workspaceDirectory,
            scripts: workspace.scripts,
            isActive,
            onStatus: setStatus,
          });
          if (!prepared || !isActive()) return;
          target = prepared.scriptName;
        }

        // A per-client project skips the shared service: the private viewer asks the
        // host for this client's own instance instead of attaching to one process.
        const selected = workspace.scripts.find((script) => script.scriptName === target);
        if (isPerClientPreview(selected)) {
          if (!perClientInstancesSupported) {
            throw new Error(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE);
          }
          setPhase("opening");
          setStatus("Opening app...");
          await openRemotePreview(
            { serverId, workspaceId, scriptName: target },
            { expanded: true, replaceExisting: true },
          );
          if (!isActive()) return;
          setSelectedName(target);
          setPhase("ready");
          setStatus("App ready");
          return;
        }

        setPhase("starting");
        const preview = await startProjectPreview({
          client,
          workspaceId,
          scriptName: target,
          isActive,
          onStatus: setStatus,
          onPreviewTerminalAvailable: (terminalId) => {
            if (isActive()) onPreviewTerminalAvailable?.(terminalId);
          },
        });
        if (!preview || !isActive()) return;
        setSelectedName(target);

        setPhase("opening");
        setStatus("Opening app...");
        await openRemotePreview(
          { serverId, workspaceId, scriptName: preview.scriptName },
          { expanded: true, replaceExisting: true },
        );
        if (!isActive()) return;
        setPhase("ready");
        setStatus("App ready");
      } catch (error) {
        if (!isActive()) return;
        setPhase("error");
        const message = describeMobilePreviewLaunchError(error);
        setStatus(message);
        toast.error(message);
      }
    },
    [
      busy,
      client,
      connected,
      onPreviewTerminalAvailable,
      perClientInstancesSupported,
      serverId,
      setDefault,
      toast,
      workspace,
      workspaceId,
    ],
  );

  const accessibilityLabel = useMemo(
    () => (status ? `${label}. ${status}` : label),
    [label, status],
  );
  const runDefault = useCallback(() => void run(), [run]);
  const fixScript = useCallback(
    (script: WorkspaceScriptPayload) => {
      void sendScriptFixRequest(buildScriptFixPrompt(script));
    },
    [sendScriptFixRequest],
  );
  const triggerStyle = useCallback(
    ({ hovered, pressed, open }: { hovered?: boolean; pressed?: boolean; open?: boolean }) => [
      styles.trigger,
      phase === "error"
        ? styles.triggerDestructive
        : (hovered || pressed || open) && styles.triggerActive,
      disabled && styles.disabled,
    ],
    [phase, disabled],
  );

  if (!hasService) {
    return (
      <Button
        variant={phase === "error" ? "destructive" : "ghost"}
        size="sm"
        leftIcon={busy ? undefined : Icon}
        loading={busy}
        disabled={disabled}
        onPress={runDefault}
        accessibilityLabel={accessibilityLabel}
        testID="mobile-development-indicator"
      />
    );
  }

  return (
    <DropdownMenu compactMode="sheet">
      <DropdownMenuTrigger
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID="mobile-development-indicator"
        disabled={disabled}
        style={triggerStyle}
      >
        {busy ? (
          <ThemedSpinner size="small" uniProps={mutedColorMapping} />
        ) : (
          <ThemedIcon
            size={controlIconSize.sm}
            uniProps={phase === "error" ? destructiveColorMapping : mutedColorMapping}
          />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        minWidth={220}
        sheetTitle="Choose app"
        testID="mobile-development-menu"
      >
        {phase === "error" && status ? (
          <Text selectable style={styles.errorDetail} testID="mobile-development-error-detail">
            {status}
          </Text>
        ) : null}
        {choices.map((script) => (
          <MobilePreviewChoice
            key={script.scriptName}
            script={script}
            selected={activeName === script.scriptName}
            fixDisabled={!client || fixPending}
            onRun={run}
            onFix={fixScript}
          />
        ))}
        <DropdownMenuSeparator />
        <WorkspaceOpenAppMenuItem />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ScriptFixAction({
  scriptName,
  disabled,
  onPress,
}: {
  scriptName: string;
  disabled: boolean;
  onPress(): void;
}): ReactElement {
  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation();
      onPress();
    },
    [onPress],
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Ask agent to fix ${scriptName}`}
      testID={`mobile-development-fix-${scriptName}`}
      hitSlop={8}
      disabled={disabled}
      onPress={handlePress}
      style={styles.fixAction}
    >
      <ThemedWandSparkles size={16} uniProps={mutedColorMapping} />
    </Pressable>
  );
}

function MobilePreviewChoice({
  script,
  selected,
  fixDisabled,
  onRun,
  onFix,
}: {
  script: WorkspaceScriptPayload;
  selected: boolean;
  fixDisabled: boolean;
  onRun(name: string): Promise<void>;
  onFix(script: WorkspaceScriptPayload): void;
}) {
  const closeMenu = useDropdownMenuClose();
  const select = useCallback(() => onRun(script.scriptName), [onRun, script.scriptName]);
  const fix = useCallback(() => {
    closeMenu();
    onFix(script);
  }, [closeMenu, onFix, script]);
  // Memoized so the row does not hand an inline JSX literal to the menu item.
  const trailingContent = useMemo(
    () => (
      <View style={styles.choiceTrailing}>
        <View style={styles.checkSlot}>
          {selected ? <ThemedCheck size={16} uniProps={mutedColorMapping} /> : null}
        </View>
        <ScriptFixAction scriptName={script.scriptName} disabled={fixDisabled} onPress={fix} />
      </View>
    ),
    [selected, script.scriptName, fixDisabled, fix],
  );
  return (
    <DropdownMenuItem
      testID={`mobile-development-choice-${script.scriptName}`}
      selected={selected}
      onSelect={select}
      trailing={trailingContent}
    >
      {script.scriptName}
    </DropdownMenuItem>
  );
}

const styles = StyleSheet.create((theme) => {
  const geometry = createControlGeometry(theme);
  return {
    trigger: {
      ...geometry.buttonSm,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: theme.spacing[2],
      borderWidth: 1,
      borderColor: "transparent",
      backgroundColor: "transparent",
      outlineWidth: 0,
      outlineColor: "transparent",
    },
    triggerActive: { backgroundColor: theme.colors.interactionHighlight },
    triggerDestructive: {
      backgroundColor: theme.colors.destructive,
      borderColor: theme.colors.destructive,
    },
    disabled: { opacity: theme.opacity[50] },
    // The selection check sits ahead of the fix action so a chosen row keeps its
    // tick while also carrying the same per-script repair the desktop menu offers.
    choiceTrailing: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[1],
    },
    checkSlot: {
      width: 16,
      alignItems: "center",
      justifyContent: "center",
    },
    fixAction: {
      width: theme.spacing[8],
      height: theme.spacing[8],
      alignItems: "center",
      justifyContent: "center",
      borderRadius: theme.borderRadius.md,
    },
    errorDetail: {
      color: theme.colors.destructive,
      fontSize: theme.fontSize.sm,
      paddingHorizontal: theme.spacing[3],
      paddingVertical: theme.spacing[2],
    },
  };
});
