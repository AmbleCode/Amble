import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  createElement,
  type ReactElement,
} from "react";
import type { GestureResponderEvent } from "react-native";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { Platform, Pressable, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useMutation } from "@tanstack/react-query";
import {
  ChevronDown,
  Copy,
  Eye,
  Globe,
  Monitor,
  Play,
  RotateCw,
  Square,
  SquareTerminal,
  WandSparkles,
  Workflow,
  Wrench,
} from "lucide-react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
// Modified by Amble: completed script diagnostics remain readable after terminal disposal.
import {
  ScriptOutput,
  buildScriptFixPrompt,
  getScriptExitStatus,
} from "@/features/diagnostics/script-diagnostics";
import { EventResponsibilityDisclosure } from "@/features/events-and-schedules/event-responsibilities";
import { useAppDiagnosis } from "@/features/app-development/app-preview";
import {
  useScriptPreviewLaunch,
  type ScriptPreviewLaunch,
} from "@/features/app-development/app-preview/launch";
import {
  isPerClientPreview,
  PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE,
} from "@/features/app-development/app-preview/startup";
import {
  WorkspaceCommandOption,
  WorkspaceCommandTrigger,
  useWorkspaceCommandSelection,
} from "@/features/app-development/app-preview/commands";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { useSessionStore } from "@/stores/session-store";
import { getHostRuntimeStore, useHostRuntimeSnapshot } from "@/runtime/host-runtime";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  useDropdownMenuClose,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MENU_ITEM_HEIGHT } from "@/components/ui/menu/menu-geometry";
import { useToast } from "@/contexts/toast-context";
import { PublicLinkControls } from "@/features/remote-routes/public-links";
import { openServiceUrl } from "@/utils/open-service-url";
import { isElectronRuntime } from "@/desktop/host";
import {
  resolveWorkspaceScriptLink,
  type WorkspaceScriptLinkKind,
  type WorkspaceScriptLinkTarget,
} from "@/utils/workspace-script-links";
import type { Theme } from "@/styles/theme";
import { useWorkspaceServiceRoutePreferencesStore } from "@/workspace-service-routes/store";
import { HEADER_CONTROL_HEIGHT } from "@/components/ui/control-geometry";
import { extraMutedIconColorMapping } from "@/components/ui/icon-color";

type RowActionIcon =
  | "copy"
  | "fix"
  | "open"
  | "responsibility"
  | "restart"
  | "start"
  | "stop"
  | "terminal";

interface WorkspaceScriptsButtonProps {
  previewLaunch?: ScriptPreviewLaunch;
  serverId: string;
  workspaceId: string;
  scripts: WorkspaceDescriptor["scripts"];
  liveTerminalIds?: readonly string[];
  onScriptTerminalStarted?: (terminalId: string, background?: boolean) => void;
  onViewTerminal?: (terminalId: string) => void;
  onViewExecution?: (input: {
    executionId: string;
    scriptName: string;
    liveTerminalId: string | null;
  }) => void;
  onOpenUrlInBrowserTab?: (url: string, scriptName: string) => void;
  /**
   * Opens a `preview.backendMode: "per-client"` service through the private viewer.
   * Omitted when the host does not provide per-client instances, so the start
   * action refuses rather than silently sharing one backend.
   */
  onOpenPerClientPreview?: (scriptName: string) => void;
  /** Opens Project settings so the workspace's commands can be added or changed. */
  onEditScripts?: () => void;
  /** Reveals the Remote Desktop tab without starting a stream. */
  onOpenRemoteDesktop?: () => void;
  hideLabels?: boolean;
  presentation?: "split" | "ghost";
  primaryAction?: boolean;
}

const ThemedPlay = withUnistyles(Play);
const ThemedSquareTerminal = withUnistyles(SquareTerminal);
const ThemedGlobe = withUnistyles(Globe);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedEye = withUnistyles(Eye);
const ThemedCopy = withUnistyles(Copy);
const ThemedRotateCw = withUnistyles(RotateCw);
const ThemedSquare = withUnistyles(Square);
const ThemedWandSparkles = withUnistyles(WandSparkles);
const ThemedWorkflow = withUnistyles(Workflow);
const ThemedWrench = withUnistyles(Wrench);
const ThemedMonitor = withUnistyles(Monitor);

const GHOST_TRIGGER_ICON_SIZE = 16;

const foregroundColorMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
});
const mutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const refreshScriptsIcon = createElement(ThemedRotateCw, {
  size: 14,
  uniProps: mutedColorMapping,
});
const blueColorMapping = (theme: Theme) => ({
  color: theme.colors.palette.blue[500],
});
const greenColorMapping = (theme: Theme) => ({
  color: theme.colors.palette.green[500],
});
const redColorMapping = (theme: Theme) => ({
  color: theme.colors.palette.red[500],
});
const playFillTransparent = { fill: "transparent" };
const ghostPlayStroke = { strokeWidth: 1.5 };
const editScriptsLeading = createElement(ThemedWrench, {
  size: 14,
  uniProps: mutedColorMapping,
});
const remoteDesktopLeading = createElement(ThemedMonitor, {
  size: 14,
  uniProps: mutedColorMapping,
});

interface ScriptRowActionButtonProps {
  accessibilityLabel: string;
  expanded?: boolean;
  disabled?: boolean;
  icon: RowActionIcon;
  onPress: () => void;
  testID: string;
  tooltipLabel: string;
}

function RowActionIconElement({
  hovered,
  icon,
}: {
  hovered?: boolean;
  icon: RowActionIcon;
}): ReactElement {
  const colorMapping = hovered ? foregroundColorMapping : mutedColorMapping;
  switch (icon) {
    case "copy":
      return <ThemedCopy size={11} uniProps={colorMapping} />;
    case "fix":
      return <ThemedWandSparkles size={12} uniProps={colorMapping} />;
    case "open":
      return <ThemedEye size={12} uniProps={colorMapping} />;
    case "responsibility":
      return <ThemedWorkflow size={12} uniProps={colorMapping} />;
    case "restart":
      return <ThemedRotateCw size={11} uniProps={colorMapping} />;
    case "start":
      return <ThemedPlay size={11} uniProps={colorMapping} {...playFillTransparent} />;
    case "stop":
      return <ThemedSquare size={11} uniProps={colorMapping} />;
    case "terminal":
      return <ThemedSquareTerminal size={12} uniProps={colorMapping} />;
  }
}

function ScriptRowActionButton({
  accessibilityLabel,
  expanded,
  disabled,
  icon,
  onPress,
  testID,
  tooltipLabel,
}: ScriptRowActionButtonProps): ReactElement {
  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation();
      onPress();
    },
    [onPress],
  );

  const renderChildren = useCallback(
    ({ hovered }: { hovered?: boolean }) => <RowActionIconElement hovered={hovered} icon={icon} />,
    [icon],
  );

  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild triggerRefProp="ref">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          aria-expanded={expanded}
          testID={testID}
          hitSlop={6}
          disabled={disabled}
          onPress={handlePress}
          style={styles.iconActionButton}
        >
          {renderChildren}
        </Pressable>
      </TooltipTrigger>
      <TooltipContent testID={`${testID}-tooltip`} side="top" align="center" offset={8}>
        <Text style={styles.tooltipText}>{tooltipLabel}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

interface ServiceLinkRowProps {
  selectedTarget: WorkspaceScriptLinkTarget;
  targets: WorkspaceScriptLinkTarget[];
  scriptName: string;
  onSelectKind: (kind: WorkspaceScriptLinkKind) => void;
  onCopy: (url: string, label: string) => void;
}

function routeLabelKey(
  kind: WorkspaceScriptLinkKind,
):
  | "workspace.scripts.routes.public"
  | "workspace.scripts.routes.paseo"
  | "workspace.scripts.routes.direct" {
  switch (kind) {
    case "public":
      return "workspace.scripts.routes.public";
    case "paseo":
      return "workspace.scripts.routes.paseo";
    case "direct":
      return "workspace.scripts.routes.direct";
  }
}

function ServiceRouteOption({
  scriptName,
  selectedKind,
  target,
  onSelect,
}: {
  scriptName: string;
  selectedKind: WorkspaceScriptLinkKind;
  target: WorkspaceScriptLinkTarget;
  onSelect: (kind: WorkspaceScriptLinkKind) => void;
}): ReactElement {
  const { t } = useTranslation();
  const handleSelect = useCallback(() => onSelect(target.kind), [onSelect, target.kind]);
  return (
    <DropdownMenuItem
      testID={`workspace-scripts-route-${scriptName}-${target.kind}`}
      selected={target.kind === selectedKind}
      showSelectedCheck
      description={target.label}
      onSelect={handleSelect}
    >
      {t(routeLabelKey(target.kind))}
    </DropdownMenuItem>
  );
}

function ServiceRouteTriggerContent({
  hovered,
  label,
}: {
  hovered: boolean;
  label: string;
}): ReactElement {
  return (
    <>
      <View style={styles.routeSelectorButton}>
        <ThemedChevronDown
          size={14}
          uniProps={hovered ? foregroundColorMapping : mutedColorMapping}
        />
      </View>
      <Text
        style={hovered ? [styles.hostLabel, styles.hostLabelActive] : styles.hostLabel}
        numberOfLines={1}
      >
        {label}
      </Text>
    </>
  );
}

function ServiceRouteSelector({
  scriptName,
  selectedTarget,
  targets,
  onSelect,
}: {
  scriptName: string;
  selectedTarget: WorkspaceScriptLinkTarget;
  targets: WorkspaceScriptLinkTarget[];
  onSelect: (kind: WorkspaceScriptLinkKind) => void;
}): ReactElement {
  const { t } = useTranslation();
  const accessibilityLabel = t("workspace.scripts.accessibility.chooseUrl", { scriptName });

  return (
    <DropdownMenu>
      <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
        <TooltipTrigger asChild triggerRefProp="ref">
          <View collapsable={false} style={styles.routeSelectorFrame}>
            <DropdownMenuTrigger
              accessibilityRole="button"
              accessibilityLabel={accessibilityLabel}
              testID={`workspace-scripts-route-${scriptName}`}
              hitSlop={6}
              style={styles.routeSelectorTrigger}
            >
              {({ hovered }) => (
                <ServiceRouteTriggerContent hovered={hovered} label={selectedTarget.label} />
              )}
            </DropdownMenuTrigger>
          </View>
        </TooltipTrigger>
        <TooltipContent
          testID={`workspace-scripts-route-${scriptName}-tooltip`}
          side="top"
          align="center"
          offset={8}
        >
          <Text style={styles.tooltipText}>{t("workspace.scripts.actions.chooseUrl")}</Text>
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent side="bottom" align="end" minWidth={220} maxWidth={280}>
        {targets.map((target) => (
          <ServiceRouteOption
            key={target.kind}
            scriptName={scriptName}
            selectedKind={selectedTarget.kind}
            target={target}
            onSelect={onSelect}
          />
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ServiceLinkRow({
  selectedTarget,
  targets,
  scriptName,
  onSelectKind,
  onCopy,
}: ServiceLinkRowProps): ReactElement {
  const { t } = useTranslation();
  const closeMenu = useDropdownMenuClose();
  const { label, url } = selectedTarget;

  const handleCopy = useCallback(() => {
    closeMenu();
    onCopy(url, label);
  }, [url, label, onCopy, closeMenu]);

  return (
    <View style={styles.hostRow}>
      {targets.length > 1 ? (
        <ServiceRouteSelector
          scriptName={scriptName}
          selectedTarget={selectedTarget}
          targets={targets}
          onSelect={onSelectKind}
        />
      ) : (
        <View style={styles.routeDisplay}>
          <View style={styles.routeSelectorButton} />
          <Text style={styles.hostLabel} numberOfLines={1}>
            {label}
          </Text>
        </View>
      )}
      <ScriptRowActionButton
        accessibilityLabel={t("workspace.scripts.accessibility.copyUrl", { scriptName })}
        testID={`workspace-scripts-copy-${scriptName}`}
        icon="copy"
        onPress={handleCopy}
        tooltipLabel={t("workspace.scripts.actions.copyUrl")}
      />
    </View>
  );
}

function ExitCodeBadge({
  code,
  scriptName,
  expanded,
  onPress,
}: {
  code: number | null;
  scriptName: string;
  expanded: boolean;
  onPress: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const accessibilityState = useMemo(() => ({ expanded }), [expanded]);
  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation();
      onPress();
    },
    [onPress],
  );
  const status = getScriptExitStatus(code);
  let label = t("workspace.scripts.states.exitCode", { code });
  if (status === "completed") label = t("workspaceChrome.chrome.scriptCompleted");
  if (status === "stopped") label = t("workspaceChrome.chrome.scriptStopped");
  const detailsLabel =
    status === "failed"
      ? t("workspaceChrome.chrome.viewErrorTimeline")
      : t("workspaceChrome.chrome.viewRunTimeline");
  const exitTextStyle =
    status === "failed" ? [styles.exitBadgeText, styles.exitBadgeTextError] : styles.exitBadgeText;
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile={false}>
      <TooltipTrigger asChild triggerRefProp="ref">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${scriptName}: ${label}. ${detailsLabel}`}
          accessibilityState={accessibilityState}
          hitSlop={8}
          onPress={handlePress}
          style={styles.exitBadge}
          testID={`workspace-scripts-exit-${scriptName}`}
        >
          <Text style={exitTextStyle}>{label}</Text>
        </Pressable>
      </TooltipTrigger>
      <TooltipContent
        testID={`workspace-scripts-exit-${scriptName}-tooltip`}
        side="top"
        align="center"
        offset={8}
      >
        <Text style={styles.tooltipText}>{detailsLabel}</Text>
      </TooltipContent>
    </Tooltip>
  );
}

function useScriptExitDiagnostics({
  script,
  isRunning,
  liveTerminalId,
  onViewTerminal,
  onViewExecution,
}: {
  script: WorkspaceDescriptor["scripts"][number];
  isRunning: boolean;
  liveTerminalId: string | null;
  onViewTerminal?: (terminalId: string) => void;
  onViewExecution?: WorkspaceScriptsButtonProps["onViewExecution"];
}): { badge: ReactElement | null; details: ReactElement | null } {
  const [expanded, setExpanded] = useState(false);
  const canViewTerminal = !!liveTerminalId && !!onViewTerminal;
  const executionId =
    "executionId" in script && typeof script.executionId === "string"
      ? script.executionId.trim()
      : "";
  const toggleOutput = useCallback(() => setExpanded((value) => !value), []);
  useEffect(
    () => setExpanded(false),
    [script.terminalId, script.exitCode, script.scriptName, isRunning],
  );
  const handleExitBadge = useCallback(() => {
    if (executionId && onViewExecution) {
      onViewExecution({ executionId, scriptName: script.scriptName, liveTerminalId });
      return;
    }
    setExpanded((value) => !value);
    if (!expanded && canViewTerminal && liveTerminalId) onViewTerminal?.(liveTerminalId);
  }, [
    canViewTerminal,
    executionId,
    expanded,
    liveTerminalId,
    onViewExecution,
    onViewTerminal,
    script.scriptName,
  ]);

  const showBadge = !isRunning && (script.exitCode != null || !!script.terminalId || !!executionId);
  return {
    badge: showBadge ? (
      <ExitCodeBadge
        code={script.exitCode ?? null}
        scriptName={script.scriptName}
        expanded={expanded}
        onPress={handleExitBadge}
      />
    ) : null,
    details: !isRunning ? (
      <View>
        {expanded && showBadge ? (
          <View
            style={styles.exitDetails}
            testID={`workspace-scripts-exit-details-${script.scriptName}`}
          >
            <Text style={styles.exitDetailsText}>
              {canViewTerminal
                ? "Terminal opened in workspace."
                : "Terminal closed · recent output only."}
            </Text>
          </View>
        ) : null}
        {script.outputTail ? (
          <ScriptOutput
            scriptName={script.scriptName}
            output={script.outputTail}
            expanded={expanded}
            onToggle={toggleOutput}
          />
        ) : null}
      </View>
    ) : null,
  };
}

interface ScriptRowProps {
  serverId: string;
  workspaceId: string;
  script: WorkspaceDescriptor["scripts"][number];
  liveTerminalIdSet: Set<string>;
  activeConnection: ReturnType<typeof useHostRuntimeSnapshot> extends infer R
    ? R extends { activeConnection: infer A }
      ? A
      : null
    : null;
  isStartPending: boolean;
  isStopPending: boolean;
  isFixPending: boolean;
  onStartScript: (scriptName: string) => void;
  onStopScript: (scriptName: string) => void;
  onRestartScript: (scriptName: string) => void;
  onFixScript: (script: WorkspaceDescriptor["scripts"][number]) => void;
  onCopyUrl: (url: string, label: string) => void;
  preferredRouteKind: WorkspaceScriptLinkKind | null;
  onSelectRouteKind: (kind: WorkspaceScriptLinkKind) => void;
  onViewTerminal?: (terminalId: string) => void;
  onViewExecution?: WorkspaceScriptsButtonProps["onViewExecution"];
  onOpenUrlInBrowserTab?: (url: string, scriptName: string) => void;
  selected: boolean;
  onSelectCommand?: (name: string) => void;
}

function resolveScriptIconColorMapping(args: {
  script: WorkspaceDescriptor["scripts"][number];
  isService: boolean;
  isRunning: boolean;
}): (theme: Theme) => { color: string } {
  const { script, isService, isRunning } = args;
  if (isService) {
    if (isRunning && script.health === "healthy") return greenColorMapping;
    if (isRunning && script.health === "unhealthy") return redColorMapping;
    if (isRunning) return blueColorMapping;
    return mutedColorMapping;
  }
  if (isRunning) return blueColorMapping;
  return mutedColorMapping;
}

function OpenServiceButton({
  url,
  scriptName,
  onOpenUrlInBrowserTab,
}: {
  url: string;
  scriptName: string;
  onOpenUrlInBrowserTab?: (url: string, scriptName: string) => void;
}) {
  const { t } = useTranslation();
  const closeMenu = useDropdownMenuClose();
  const openInStudio =
    isElectronRuntime() || Platform.OS !== "web" ? onOpenUrlInBrowserTab : undefined;
  const handleOpen = useCallback(() => {
    closeMenu();
    if (openInStudio) openInStudio(url, scriptName);
    else void openServiceUrl(url);
  }, [closeMenu, openInStudio, url, scriptName]);
  const label = openInStudio
    ? t("workspaceChrome.chrome.openNamedInStudio", { name: scriptName })
    : t("workspace.scripts.accessibility.openService", { scriptName });
  const tooltip = openInStudio
    ? t("workspaceChrome.chrome.openInStudio")
    : t("workspace.scripts.actions.openService");
  return (
    <ScriptRowActionButton
      accessibilityLabel={label}
      testID={`workspace-scripts-open-${scriptName}`}
      icon="open"
      onPress={handleOpen}
      tooltipLabel={tooltip}
    />
  );
}

function ScriptRow({
  serverId,
  workspaceId,
  script,
  liveTerminalIdSet,
  activeConnection,
  isStartPending,
  isStopPending,
  isFixPending,
  onStartScript,
  onStopScript,
  onRestartScript,
  onFixScript,
  onCopyUrl,
  preferredRouteKind,
  onSelectRouteKind,
  onViewTerminal,
  onViewExecution,
  onOpenUrlInBrowserTab,
  selected,
  onSelectCommand,
}: ScriptRowProps): ReactElement {
  const { t } = useTranslation();
  const isRunning = script.lifecycle === "running";
  const isService = (script.type ?? "service") === "service";
  const serviceLink = resolveWorkspaceScriptLink({ script, activeConnection });
  const selectedLink =
    isService && isRunning
      ? (serviceLink.targets.find((target) => target.kind === preferredRouteKind) ??
        serviceLink.primary)
      : null;
  const liveTerminalId =
    script.terminalId && liveTerminalIdSet.has(script.terminalId) ? script.terminalId : null;
  const exitDiagnostics = useScriptExitDiagnostics({
    script,
    isRunning,
    liveTerminalId,
    onViewTerminal,
    onViewExecution,
  });

  const iconColorMapping = resolveScriptIconColorMapping({ script, isService, isRunning });
  const ScriptIcon = isService ? ThemedGlobe : ThemedSquareTerminal;

  const handleView = useCallback(() => {
    if (liveTerminalId) onViewTerminal?.(liveTerminalId);
  }, [liveTerminalId, onViewTerminal]);

  const handleRun = useCallback(() => {
    onStartScript(script.scriptName);
  }, [onStartScript, script.scriptName]);

  const handleStop = useCallback(() => {
    onStopScript(script.scriptName);
  }, [onStopScript, script.scriptName]);

  const handleRestart = useCallback(() => {
    onRestartScript(script.scriptName);
  }, [onRestartScript, script.scriptName]);

  const closeMenu = useDropdownMenuClose();
  const handleFix = useCallback(() => {
    closeMenu();
    onFixScript(script);
  }, [closeMenu, onFixScript, script]);

  const fixAction = (
    <ScriptRowActionButton
      accessibilityLabel={t("workspaceChrome.chrome.askAgentFix", { name: script.scriptName })}
      testID={`workspace-scripts-fix-${script.scriptName}`}
      disabled={isFixPending}
      icon="fix"
      onPress={handleFix}
      tooltipLabel={t("workspaceChrome.chrome.askAgentFix", { name: script.scriptName })}
    />
  );

  const scriptNameStyle = useMemo(
    () => (isRunning ? [styles.scriptName, styles.scriptNameActive] : styles.scriptName),
    [isRunning],
  );

  const viewAction =
    isRunning && liveTerminalId ? (
      <ScriptRowActionButton
        accessibilityLabel={t("workspace.scripts.accessibility.viewTerminal", {
          scriptName: script.scriptName,
        })}
        testID={`workspace-scripts-view-${script.scriptName}`}
        icon="terminal"
        onPress={handleView}
        tooltipLabel={t("workspace.scripts.actions.view")}
      />
    ) : null;

  const openServiceAction = selectedLink ? (
    <OpenServiceButton
      url={selectedLink.url}
      scriptName={script.scriptName}
      onOpenUrlInBrowserTab={onOpenUrlInBrowserTab}
    />
  ) : null;

  const lifecycleAction = isRunning ? (
    <ScriptRowActionButton
      accessibilityLabel={t("workspace.scripts.accessibility.stopScript", {
        scriptName: script.scriptName,
      })}
      testID={`workspace-scripts-stop-${script.scriptName}`}
      disabled={isStopPending}
      icon="stop"
      onPress={handleStop}
      tooltipLabel={t("workspace.scripts.actions.stop")}
    />
  ) : (
    <ScriptRowActionButton
      accessibilityLabel={t("workspace.scripts.accessibility.runScript", {
        scriptName: script.scriptName,
      })}
      testID={`workspace-scripts-start-${script.scriptName}`}
      disabled={isStartPending}
      icon="start"
      onPress={handleRun}
      tooltipLabel={t("workspaceChrome.chrome.runScript", { name: script.scriptName })}
    />
  );

  return (
    <EventResponsibilityDisclosure
      serverId={serverId}
      workspaceId={workspaceId}
      scriptName={script.scriptName}
      executionId={script.executionId}
    >
      {({ expanded, toggle, content }) => (
        <View
          testID={`workspace-scripts-item-${script.scriptName}`}
          accessibilityLabel={t("workspace.scripts.accessibility.script", {
            scriptName: script.scriptName,
          })}
        >
          <View style={styles.scriptHeader}>
            <Tooltip delayDuration={300} enabledOnDesktop enabledOnMobile={false}>
              <TooltipTrigger asChild>
                <View
                  accessibilityLabel={
                    isService
                      ? t("workspaceChrome.chrome.appService")
                      : t("workspaceChrome.chrome.command")
                  }
                >
                  <ScriptIcon size={14} uniProps={iconColorMapping} style={styles.scriptIcon} />
                </View>
              </TooltipTrigger>
              <TooltipContent side="left">
                <Text style={styles.tooltipText}>
                  {isService
                    ? t("workspaceChrome.chrome.appService")
                    : t("workspaceChrome.chrome.command")}
                </Text>
              </TooltipContent>
            </Tooltip>
            {onSelectCommand ? (
              <View style={styles.commandChoice}>
                <WorkspaceCommandOption
                  name={script.scriptName}
                  selected={selected}
                  onSelect={onSelectCommand}
                />
              </View>
            ) : (
              <Text style={scriptNameStyle} numberOfLines={1}>
                {script.scriptName}
              </Text>
            )}
            {exitDiagnostics.badge}
            <View style={styles.rowActions}>
              {fixAction}
              <ScriptRowActionButton
                accessibilityLabel={t("workspaceChrome.chrome.failureResponsibilityFor", {
                  name: script.scriptName,
                })}
                expanded={expanded}
                testID={`workspace-scripts-responsibility-${script.scriptName}`}
                icon="responsibility"
                onPress={toggle}
                tooltipLabel={t("workspaceChrome.chrome.failureResponsibility")}
              />
              {openServiceAction}
              {viewAction}
              {isRunning ? (
                <ScriptRowActionButton
                  accessibilityLabel={t("workspace.scripts.accessibility.restartScript", {
                    scriptName: script.scriptName,
                  })}
                  testID={`workspace-scripts-restart-${script.scriptName}`}
                  disabled={isStopPending}
                  icon="restart"
                  onPress={handleRestart}
                  tooltipLabel={t("workspace.scripts.actions.restart")}
                />
              ) : null}
              {lifecycleAction}
            </View>
          </View>
          {exitDiagnostics.details}
          {content}
          {selectedLink ? (
            <View style={styles.hostList}>
              <ServiceLinkRow
                selectedTarget={selectedLink}
                targets={serviceLink.targets}
                scriptName={script.scriptName}
                onSelectKind={onSelectRouteKind}
                onCopy={onCopyUrl}
              />
            </View>
          ) : null}
          {isService && isRunning ? (
            <PublicLinkControls
              serverId={serverId}
              workspaceId={workspaceId}
              scriptName={script.scriptName}
            />
          ) : null}
        </View>
      )}
    </EventResponsibilityDisclosure>
  );
}

function ScriptMenuTrigger({
  scripts,
  presentation,
  primaryAction,
  selected,
  disabled,
  pending,
  onRun,
  hideLabels,
}: {
  scripts: WorkspaceDescriptor["scripts"];
  presentation: "split" | "ghost";
  primaryAction: boolean;
  selected: WorkspaceDescriptor["scripts"][number] | undefined;
  disabled: boolean;
  pending: boolean;
  onRun(name: string): void;
  hideLabels?: boolean;
}) {
  const { t } = useTranslation();
  const triggerStyle = useCallback(
    ({ hovered, pressed, open }: { hovered: boolean; pressed: boolean; open: boolean }) => [
      presentation === "ghost" ? styles.ghostButton : styles.splitButtonPrimary,
      (hovered || pressed || open) &&
        (presentation === "ghost" ? styles.ghostButtonHovered : styles.splitButtonPrimaryHovered),
    ],
    [presentation],
  );

  const hasAnyRunning = scripts.some((s) => s.lifecycle === "running");
  const triggerPlayMapping = hasAnyRunning ? blueColorMapping : mutedColorMapping;
  const triggerIconSize = presentation === "ghost" ? GHOST_TRIGGER_ICON_SIZE : 14;
  const triggerPlayProps =
    presentation === "ghost" ? { ...playFillTransparent, ...ghostPlayStroke } : playFillTransparent;

  return primaryAction ? (
    <WorkspaceCommandTrigger
      selected={selected}
      disabled={disabled}
      pending={pending}
      onRun={onRun}
      hideLabels={hideLabels}
    />
  ) : (
    <DropdownMenuTrigger
      testID="workspace-scripts-button"
      style={triggerStyle}
      accessibilityRole="button"
      accessibilityLabel={t("workspace.scripts.accessibility.trigger")}
    >
      <View style={styles.splitButtonContent}>
        <ThemedPlay size={triggerIconSize} uniProps={triggerPlayMapping} {...triggerPlayProps} />
        {!hideLabels && <Text style={styles.splitButtonText}>{t("workspace.scripts.title")}</Text>}
        {presentation === "split" ? (
          <ThemedChevronDown size={16} uniProps={extraMutedIconColorMapping} />
        ) : null}
      </View>
    </DropdownMenuTrigger>
  );
}

function useRefreshScripts(input: {
  serverId: string;
  workspaceId: string;
  client: DaemonClient | null;
  toast: ReturnType<typeof useToast>;
}) {
  const { serverId, workspaceId, client, toast } = input;
  const [refreshingScripts, setRefreshingScripts] = useState(false);
  const refreshScope = useRef(0);
  useEffect(() => {
    refreshScope.current += 1;
    setRefreshingScripts(false);
  }, [client, serverId, workspaceId]);
  const refreshScripts = useCallback(async () => {
    if (!client || refreshingScripts) return;
    const scope = ++refreshScope.current;
    setRefreshingScripts(true);
    try {
      await getHostRuntimeStore().refreshWorkspaceScripts({ serverId, workspaceId });
    } catch (error) {
      if (scope === refreshScope.current) {
        toast.show(error instanceof Error ? error.message : "Could not refresh scripts.", {
          variant: "error",
        });
      }
    } finally {
      if (scope === refreshScope.current) setRefreshingScripts(false);
    }
  }, [client, refreshingScripts, serverId, workspaceId, toast]);
  return { refreshingScripts, refreshScripts };
}

function commandSelectionAction(primaryAction: boolean, select: (scriptName: string) => void) {
  return primaryAction ? select : undefined;
}

export function WorkspaceScriptsButton(props: WorkspaceScriptsButtonProps): ReactElement | null {
  return props.previewLaunch ? (
    <WorkspaceScriptsButtonContent {...props} previewLaunch={props.previewLaunch} />
  ) : (
    <WorkspaceScriptsButtonOwner {...props} />
  );
}

function WorkspaceScriptsButtonOwner(props: WorkspaceScriptsButtonProps) {
  const previewLaunch = useScriptPreviewLaunch(props);
  return <WorkspaceScriptsButtonContent {...props} previewLaunch={previewLaunch} />;
}

function WorkspaceScriptsButtonContent({
  previewLaunch,
  serverId,
  workspaceId,
  scripts,
  liveTerminalIds = [],
  onScriptTerminalStarted,
  onViewTerminal,
  onViewExecution,
  onOpenUrlInBrowserTab,
  onOpenPerClientPreview,
  onEditScripts,
  onOpenRemoteDesktop,
  hideLabels,
  presentation = "split",
  primaryAction = false,
}: WorkspaceScriptsButtonProps & { previewLaunch: ScriptPreviewLaunch }): ReactElement | null {
  const { selected, select } = useWorkspaceCommandSelection({ serverId, workspaceId, scripts });
  const { t } = useTranslation();
  const toast = useToast();
  const { send: sendScriptFixRequest, pending: scriptFixPending } = useAppDiagnosis({
    serverId,
    workspaceId,
  });
  const client = useSessionStore((state) => state.sessions[serverId]?.client ?? null);
  const activeConnection = useHostRuntimeSnapshot(serverId)?.activeConnection ?? null;
  const preferredRouteKind = useWorkspaceServiceRoutePreferencesStore(
    (state) => state.byServerId[serverId] ?? null,
  );
  const setPreferredRoute = useWorkspaceServiceRoutePreferencesStore(
    (state) => state.setPreferredRoute,
  );
  const liveTerminalIdSet = useMemo(() => new Set(liveTerminalIds), [liveTerminalIds]);
  const pendingRestartRef = useRef<Set<string>>(new Set());
  const { refreshingScripts, refreshScripts } = useRefreshScripts({
    client,
    serverId,
    workspaceId,
    toast,
  });

  const { startApp, pendingApp, cancelAppStart } = previewLaunch;
  useEffect(() => {
    pendingRestartRef.current.clear();
  }, [client, serverId, workspaceId]);

  const startScriptMutation = useMutation({
    mutationFn: async (scriptName: string) => {
      if (!client) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      const result = await client.startWorkspaceScript(workspaceId, scriptName);
      if (result.error) {
        throw new Error(result.error);
      }
      return result;
    },
    onError: (error, scriptName) => {
      toast.show(
        error instanceof Error
          ? error.message
          : t("workspace.scripts.states.startFailed", { scriptName }),
        {
          variant: "error",
        },
      );
    },
    onSuccess: (result) => {
      if (result.terminalId) {
        onScriptTerminalStarted?.(result.terminalId, false);
      }
    },
  });
  const mutateScript = startScriptMutation.mutate;
  const startScript = useCallback(
    (scriptName: string) => {
      const service = scripts.find(
        (script) => script.scriptName === scriptName && script.type === "service",
      );
      if (service && isPerClientPreview(service)) {
        if (onOpenPerClientPreview) onOpenPerClientPreview(scriptName);
        else toast.show(PREVIEW_INSTANCE_UNSUPPORTED_MESSAGE, { variant: "error" });
        return;
      }
      if (onOpenUrlInBrowserTab && service) {
        void startApp(scriptName);
      } else {
        mutateScript(scriptName);
      }
    },
    [onOpenPerClientPreview, onOpenUrlInBrowserTab, scripts, startApp, mutateScript, toast],
  );

  const stopScriptMutation = useMutation({
    mutationFn: async (scriptName: string) => {
      if (!client) {
        throw new Error(t("common.errors.daemonClientUnavailable"));
      }
      const terminalId = scripts.find((s) => s.scriptName === scriptName)?.terminalId;
      if (!terminalId) {
        throw new Error(t("workspace.scripts.states.stopFailed", { scriptName }));
      }
      const result = await client.killTerminal(terminalId);
      if (!result.success) {
        throw new Error(t("workspace.scripts.states.stopFailed", { scriptName }));
      }
    },
    onError: (error, scriptName) => {
      pendingRestartRef.current.delete(scriptName);
      toast.show(
        error instanceof Error
          ? error.message
          : t("workspace.scripts.states.stopFailed", { scriptName }),
        {
          variant: "error",
        },
      );
    },
  });

  // Restart = kill the script terminal, then start again once the daemon
  // reports the script as stopped (it tears the runtime entry down on exit).
  useEffect(() => {
    const pending = pendingRestartRef.current;
    if (pending.size === 0) return;
    for (const script of scripts) {
      if (!pending.has(script.scriptName) || script.lifecycle === "running") continue;
      pending.delete(script.scriptName);
      startScript(script.scriptName);
    }
  }, [scripts, startScript]);

  const handleStartScript = useCallback(
    (scriptName: string) => {
      select(scriptName);
      startScript(scriptName);
    },
    [startScript, select],
  );

  const handleStopScript = useCallback(
    (scriptName: string) => {
      cancelAppStart();
      stopScriptMutation.mutate(scriptName);
    },
    [stopScriptMutation, cancelAppStart],
  );

  const handleRestartScript = useCallback(
    (scriptName: string) => {
      cancelAppStart();
      pendingRestartRef.current.add(scriptName);
      stopScriptMutation.mutate(scriptName);
    },
    [stopScriptMutation, cancelAppStart],
  );

  const handleFixScript = useCallback(
    (script: WorkspaceDescriptor["scripts"][number]) => {
      void sendScriptFixRequest(buildScriptFixPrompt(script));
    },
    [sendScriptFixRequest],
  );

  const handleCopyUrl = useCallback(
    (url: string, label: string) => {
      void Clipboard.setStringAsync(url);
      toast.copied(label);
    },
    [toast],
  );

  const handleSelectRouteKind = useCallback(
    (kind: WorkspaceScriptLinkKind) => setPreferredRoute(serverId, kind),
    [serverId, setPreferredRoute],
  );
  return (
    <View style={styles.row}>
      {pendingApp && !primaryAction ? (
        <Text style={styles.splitButtonText} accessibilityLiveRegion="polite">
          {t("workspaceChrome.chrome.openingApp")}
        </Text>
      ) : null}
      <View style={presentation === "ghost" ? styles.ghostButtonFrame : styles.splitButton}>
        <DropdownMenu>
          <ScriptMenuTrigger
            scripts={scripts}
            presentation={presentation}
            primaryAction={primaryAction}
            selected={selected}
            disabled={!client}
            pending={!!pendingApp || startScriptMutation.isPending}
            onRun={handleStartScript}
            hideLabels={hideLabels}
          />
          <DropdownMenuContent
            align="end"
            minWidth={200}
            maxWidth={primaryAction ? 400 : 280}
            testID="workspace-scripts-menu"
            scrollable
            maxHeight={480}
          >
            {scripts.map((script) => (
              <ScriptRow
                key={script.scriptName}
                serverId={serverId}
                workspaceId={workspaceId}
                script={script}
                liveTerminalIdSet={liveTerminalIdSet}
                activeConnection={activeConnection}
                isStartPending={startScriptMutation.isPending}
                isStopPending={stopScriptMutation.isPending}
                isFixPending={scriptFixPending || !client}
                onStartScript={handleStartScript}
                onStopScript={handleStopScript}
                onRestartScript={handleRestartScript}
                onFixScript={handleFixScript}
                onCopyUrl={handleCopyUrl}
                preferredRouteKind={preferredRouteKind}
                onSelectRouteKind={handleSelectRouteKind}
                onViewTerminal={onViewTerminal}
                onViewExecution={onViewExecution}
                onOpenUrlInBrowserTab={onOpenUrlInBrowserTab}
                selected={selected?.scriptName === script.scriptName}
                onSelectCommand={commandSelectionAction(primaryAction, select)}
              />
            ))}
            <DropdownMenuSeparator />
            {onOpenRemoteDesktop ? (
              <DropdownMenuItem
                testID="workspace-scripts-remote-desktop"
                leading={remoteDesktopLeading}
                onSelect={onOpenRemoteDesktop}
              >
                {t("workspaceChrome.chrome.remoteDesktop")}
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuItem
              testID="workspace-scripts-refresh"
              leading={refreshScriptsIcon}
              disabled={!client || refreshingScripts}
              onSelect={refreshScripts}
            >
              {refreshingScripts
                ? t("workspaceChrome.chrome.refreshingScripts")
                : t("workspaceChrome.chrome.refreshScripts")}
            </DropdownMenuItem>
            <DropdownMenuItem
              testID="workspace-scripts-edit"
              leading={editScriptsLeading}
              disabled={!onEditScripts}
              onSelect={onEditScripts}
            >
              {t("workspaceChrome.chrome.editScripts")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </View>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 0,
  },
  splitButton: {
    height: HEADER_CONTROL_HEIGHT,
    flexDirection: "row",
    alignItems: "stretch",
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    overflow: "hidden",
  },
  ghostButtonFrame: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  ghostButton: {
    width: theme.spacing[8],
    height: theme.spacing[8],
    padding: 0,
    borderRadius: theme.borderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  ghostButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
  splitButtonPrimary: {
    paddingHorizontal: {
      xs: theme.spacing[3],
      md: theme.spacing[2],
    },
    justifyContent: "center",
  },
  splitButtonPrimaryHovered: {
    backgroundColor: theme.colors.surface2,
  },
  splitButtonText: {
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
    color: theme.colors.foreground,
    fontWeight: theme.fontWeight.normal,
  },
  splitButtonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: {
      xs: theme.spacing[1.5],
      md: theme.spacing[1],
    },
    minHeight: theme.fontSize.base * 1.5,
  },
  scriptHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: theme.spacing[1],
    minHeight: MENU_ITEM_HEIGHT,
  },
  scriptIcon: {
    flexShrink: 0,
  },
  scriptName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    lineHeight: 18,
    flex: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
  },
  scriptNameActive: {
    color: theme.colors.foreground,
  },
  commandChoice: { flex: 1, minWidth: 0 },
  // The row's name (or its command choice) is the only flexible element, so a
  // running row — which carries the most actions — can never starve its label.
  // Actions sit in one fixed group: a clear gap from the name, tight within,
  // and every button on the same 24px rail whether a row shows one or four.
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
    flexShrink: 0,
  },
  hostList: {
    marginTop: 2,
    paddingHorizontal: theme.spacing[3],
  },
  hostRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[0.5],
    minHeight: 18,
  },
  routeDisplay: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  hostLabel: {
    flexShrink: 1,
    fontSize: theme.fontSize.sm,
    lineHeight: 14,
    color: theme.colors.foregroundMuted,
  },
  hostLabelActive: {
    color: theme.colors.foreground,
  },
  exitBadge: {
    paddingHorizontal: theme.spacing[1.5],
    paddingVertical: 1,
    minHeight: theme.spacing[6],
    justifyContent: "center",
    borderRadius: 2,
    backgroundColor: theme.colors.surface2,
    flexShrink: 0,
  },
  exitBadgeText: {
    fontSize: 10,
    lineHeight: 12,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  exitBadgeTextError: {
    color: theme.colors.palette.red[300],
  },
  exitDetails: {
    paddingHorizontal: theme.spacing[3],
    paddingBottom: theme.spacing[1],
  },
  exitDetailsText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  iconActionButton: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  routeSelectorButton: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  routeSelectorFrame: {
    flex: 1,
    minWidth: 0,
  },
  routeSelectorTrigger: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minWidth: 0,
  },
  tooltipText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.popoverForeground,
  },
}));
