// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createElement, useCallback, useMemo, useState, type ReactElement } from "react";
import type { GestureResponderEvent } from "react-native";
import { Pressable, Text, View } from "react-native";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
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
import type { WorkspaceDescriptor } from "@/stores/session-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  type MenuPageDefinition,
  useDropdownMenuClose,
  useDropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MENU_ITEM_HEIGHT } from "@/components/ui/menu/menu-geometry";
import { openExternalUrl } from "@/utils/open-external-url";
import { openServiceUrl } from "@/utils/open-service-url";
import { stripUrlProtocol, type WorkspaceScriptLinkTarget } from "@/utils/workspace-script-links";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { useToast } from "@/contexts/toast-context";
import { ServicePublicLinkItem } from "./public-link-item";
import type { Theme } from "@/styles/theme";
import { HEADER_CONTROL_HEIGHT } from "@/components/ui/control-geometry";
import { extraMutedIconColorMapping } from "@/components/ui/icon-color";
import { useWorkspaceCommandSelection } from "@/features/app-development/app-preview";
import {
  WorkspaceCommandOption,
  WorkspaceCommandTrigger,
} from "@/features/app-development/app-preview/commands";
import { ScriptOutput } from "@/features/diagnostics/script-diagnostics";
import {
  useWorkspaceViewsMenu,
  ViewOpenDot,
  WorkspaceOpenAppMenuItem,
} from "@/features/navigation/product-navigation";
import { EventResponsibilityDisclosure } from "@/features/events-and-schedules/event-responsibilities";
import { ExitCodeBadge, ScriptIcon } from "./script-marks";
import { scriptToneColorMapping } from "./script-status";
import { TunnelProvidersPage } from "./tunnel-picker-page";
import type { WorkspaceScriptActions } from "./use-workspace-script-actions";

type RowActionIcon =
  | "copy"
  | "external"
  | "fix"
  | "open"
  | "responsibility"
  | "restart"
  | "start"
  | "stop"
  | "terminal";

interface WorkspaceScriptsButtonProps {
  actions: WorkspaceScriptActions;
  scripts: WorkspaceDescriptor["scripts"];
  liveTerminalIds?: readonly string[];
  onViewTerminal?: (terminalId: string) => void;
  onOpenUrlInBrowserTab?: (url: string, scriptName?: string) => void;
  hideLabels?: boolean;
  onOpenRemoteDesktop?: () => void;
  onEditScripts?: () => void;
  serverId?: string;
  workspaceId?: string;
  /** The wide header: a button that runs the chosen script, with the menu behind its arrow. */
  primaryAction?: boolean;
}

const SCRIPT_MENU_MAX_HEIGHT = 480;

const ThemedPlay = withUnistyles(Play);
const ThemedSquareTerminal = withUnistyles(SquareTerminal);
const ThemedExternalLink = withUnistyles(ExternalLink);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronRight = withUnistyles(ChevronRight);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedEye = withUnistyles(Eye);
const ThemedWandSparkles = withUnistyles(WandSparkles);
const ThemedCopy = withUnistyles(Copy);
const ThemedRotateCw = withUnistyles(RotateCw);
const ThemedSquare = withUnistyles(Square);
const ThemedMonitor = withUnistyles(Monitor);
const ThemedWorkflow = withUnistyles(Workflow);
const ThemedWrench = withUnistyles(Wrench);

const foregroundColorMapping = (theme: Theme) => ({
  color: theme.colors.foreground,
});
const mutedColorMapping = (theme: Theme) => ({
  color: theme.colors.foregroundMuted,
});
const playFillTransparent = { fill: "transparent" };
const remoteDesktopLeading = createElement(ThemedMonitor, {
  size: 14,
  uniProps: mutedColorMapping,
});
const refreshScriptsLeading = createElement(ThemedRotateCw, {
  size: 14,
  uniProps: mutedColorMapping,
});
const editScriptsLeading = createElement(ThemedWrench, { size: 14, uniProps: mutedColorMapping });

function tunnelPageId(scriptName: string): string {
  return `workspace-scripts-tunnel/${scriptName}`;
}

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
    case "external":
      return <ThemedExternalLink size={12} uniProps={colorMapping} />;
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
  disabled,
  expanded,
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

function ServiceLocalLinkRow({
  target,
  scriptName,
  onCopy,
}: {
  target: WorkspaceScriptLinkTarget;
  scriptName: string;
  onCopy: (target: WorkspaceScriptLinkTarget) => void;
}): ReactElement {
  const { t } = useTranslation();
  const closeMenu = useDropdownMenuClose();

  const handleCopy = useCallback(() => {
    closeMenu();
    onCopy(target);
  }, [target, onCopy, closeMenu]);

  return (
    <View style={styles.hostRow}>
      <View style={styles.routeDisplay}>
        <View style={styles.leadingSlot} />
        <Text style={styles.hostLabel} numberOfLines={1}>
          {target.label}
        </Text>
      </View>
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

/**
 * Text on a host sub-row whose full story does not fit on one line: the whole URL, the provider,
 * an error. The row keeps one short line; the rest is a hover or a press away.
 */
function HostRowText({
  label,
  detail,
  tone = "muted",
  testID,
}: {
  label: string;
  detail: readonly string[];
  tone?: "muted" | "active" | "danger";
  testID?: string;
}): ReactElement {
  const textStyle = useMemo(
    () => [
      styles.hostLabel,
      tone === "active" ? styles.hostLabelActive : null,
      tone === "danger" ? styles.hostLabelDanger : null,
    ],
    [tone],
  );
  // Touch has no hover, so a press opens the same detail.
  return (
    <Tooltip delayDuration={250} enabledOnDesktop enabledOnMobile>
      <TooltipTrigger asChild>
        <Text style={textStyle} numberOfLines={1} testID={testID}>
          {label}
        </Text>
      </TooltipTrigger>
      <TooltipContent side="top" align="start" offset={8}>
        {detail.map((line) => (
          <Text key={line} style={styles.tooltipText}>
            {line}
          </Text>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * "Tunnel ›" under a service with no tunnel. It is an address the service could have, so it
 * sits on the host rail like `localhost:<port>` rather than on the service rail. The engine owns
 * the anchor and hover intent; the anchor spans the surface so the provider flyout clears it.
 */
function TunnelTriggerRow({ scriptName }: { scriptName: string }): ReactElement {
  const { t } = useTranslation();
  const { anchorRef, anchorProps, isOpen, open } = useDropdownMenuSubTrigger({
    id: tunnelPageId(scriptName),
  });
  const labelStyle = useMemo(
    () => (isOpen ? [styles.hostLabel, styles.hostLabelActive] : styles.hostLabel),
    [isOpen],
  );
  const accessibilityState = useMemo(() => ({ expanded: isOpen }), [isOpen]);
  return (
    <View ref={anchorRef} collapsable={false} {...anchorProps}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("workspace.scripts.accessibility.tunnel", { scriptName })}
        accessibilityState={accessibilityState}
        testID={`workspace-scripts-tunnel-${scriptName}`}
        onPress={open}
        style={styles.hostRow}
      >
        <View style={styles.routeDisplay}>
          <View style={styles.leadingSlot} />
          <Text style={labelStyle} numberOfLines={1}>
            {t("workspace.scripts.tunnel.title")}
          </Text>
        </View>
        <View style={styles.iconActionButton}>
          <ThemedChevronRight
            size={11}
            uniProps={isOpen ? foregroundColorMapping : mutedColorMapping}
          />
        </View>
      </Pressable>
    </View>
  );
}

type WorkspaceScript = WorkspaceDescriptor["scripts"][number];
type WorkspaceScriptTunnel = NonNullable<WorkspaceScript["tunnel"]>;

/** The host rows a running service shows for its tunnel, one per tunnel state. */
function ServiceTunnelRows({
  script,
  actions,
}: {
  script: WorkspaceScript;
  actions: WorkspaceScriptActions;
}): ReactElement {
  const { tunnel } = script;
  if (!tunnel) {
    return actions.isOpeningTunnel(script.scriptName) ? (
      <TunnelStatusRow script={script} actions={actions} tunnel={null} />
    ) : (
      <TunnelTriggerRows
        scriptName={script.scriptName}
        openError={actions.getTunnelError(script.scriptName)}
      />
    );
  }
  if (tunnel.state === "ready" && tunnel.url) {
    return <TunnelReadyRow script={script} actions={actions} tunnel={tunnel} url={tunnel.url} />;
  }
  return <TunnelStatusRow script={script} actions={actions} tunnel={tunnel} />;
}

function TunnelTriggerRows({
  scriptName,
  openError,
}: {
  scriptName: string;
  openError: string | null;
}): ReactElement {
  return (
    <>
      <TunnelTriggerRow scriptName={scriptName} />
      {openError ? (
        <View style={styles.hostRow}>
          <View style={styles.routeDisplay}>
            <View style={styles.leadingSlot} />
            <HostRowText
              label={openError}
              detail={[openError]}
              tone="danger"
              testID={`workspace-scripts-tunnel-error-${scriptName}`}
            />
          </View>
        </View>
      ) : null}
    </>
  );
}

function TunnelStopButton({
  script,
  actions,
}: {
  script: WorkspaceScript;
  actions: WorkspaceScriptActions;
}): ReactElement {
  const { t } = useTranslation();
  const { closeTunnel } = actions;
  const { scriptName } = script;
  const handleStop = useCallback(() => {
    closeTunnel(script);
  }, [closeTunnel, script]);
  return (
    <ScriptRowActionButton
      accessibilityLabel={t("workspace.scripts.accessibility.stopTunnel", { scriptName })}
      testID={`workspace-scripts-tunnel-stop-${scriptName}`}
      disabled={actions.isClosingTunnel(scriptName)}
      icon="stop"
      onPress={handleStop}
      tooltipLabel={t("workspace.scripts.tunnel.stop")}
    />
  );
}

/** The tunnel's host on the host rail, with the full URL and provider behind its tooltip. */
function TunnelReadyRow({
  script,
  actions,
  tunnel,
  url,
}: {
  script: WorkspaceScript;
  actions: WorkspaceScriptActions;
  tunnel: WorkspaceScriptTunnel;
  url: string;
}): ReactElement {
  const { t } = useTranslation();
  const closeMenu = useDropdownMenuClose();
  const { scriptName } = script;
  const { copyUrl } = actions;
  const host = stripUrlProtocol(url);
  const providerLabel = actions.getTunnelProviderLabel(tunnel.providerId);
  const detail = useMemo(
    () => [
      url,
      tunnel.stability === "ephemeral"
        ? `${providerLabel} · ${t("workspace.scripts.tunnel.ephemeralNote")}`
        : providerLabel,
    ],
    [providerLabel, t, tunnel.stability, url],
  );

  const handleOpen = useCallback(() => {
    closeMenu();
    void openExternalUrl(url);
  }, [closeMenu, url]);

  const handleCopy = useCallback(() => {
    closeMenu();
    copyUrl({ url, label: host });
  }, [closeMenu, copyUrl, host, url]);

  return (
    <View style={styles.hostRow} testID={`workspace-scripts-tunnel-active-${scriptName}`}>
      <View style={styles.routeDisplay}>
        <View style={styles.leadingSlot} />
        <HostRowText label={host} detail={detail} tone="active" />
      </View>
      <ScriptRowActionButton
        accessibilityLabel={t("workspace.scripts.accessibility.openTunnelUrl", { scriptName })}
        testID={`workspace-scripts-tunnel-open-${scriptName}`}
        icon="external"
        onPress={handleOpen}
        tooltipLabel={t("workspace.scripts.tunnel.openUrl")}
      />
      <ScriptRowActionButton
        accessibilityLabel={t("workspace.scripts.accessibility.copyTunnelUrl", { scriptName })}
        testID={`workspace-scripts-tunnel-copy-${scriptName}`}
        icon="copy"
        onPress={handleCopy}
        tooltipLabel={t("workspace.scripts.tunnel.copyUrl")}
      />
      <TunnelStopButton script={script} actions={actions} />
    </View>
  );
}

/**
 * A tunnel on its way up or down: connecting, reconnecting, or failed. One short line on the
 * host rail, the provider and full error behind its tooltip. `tunnel` is null while the daemon
 * has not answered the open request yet, when there is nothing to stop.
 */
function TunnelStatusRow({
  script,
  actions,
  tunnel,
}: {
  script: WorkspaceScript;
  actions: WorkspaceScriptActions;
  tunnel: WorkspaceScriptTunnel | null;
}): ReactElement {
  const { t } = useTranslation();
  const providerLabel = tunnel ? actions.getTunnelProviderLabel(tunnel.providerId) : null;
  const failed = tunnel?.state === "error";
  const label = failed
    ? (tunnel.error ?? t("workspace.scripts.tunnel.errorFallback"))
    : t(
        tunnel?.state === "reconnecting"
          ? "workspace.scripts.tunnel.reconnecting"
          : "workspace.scripts.tunnel.connecting",
      );
  const detail = useMemo(
    () => (providerLabel ? [providerLabel, label] : [label]),
    [label, providerLabel],
  );

  return (
    <View style={styles.hostRow} testID={`workspace-scripts-tunnel-active-${script.scriptName}`}>
      <View style={styles.routeDisplay}>
        <View style={styles.leadingSlot} />
        <HostRowText label={label} detail={detail} tone={failed ? "danger" : "muted"} />
        {failed ? null : <ThemedLoadingSpinner size={10} uniProps={mutedColorMapping} />}
      </View>
      {tunnel ? <TunnelStopButton script={script} actions={actions} /> : null}
    </View>
  );
}

function ScriptRowName({
  name,
  running,
  selected,
  choosable,
  onChoose,
}: {
  name: string;
  running: boolean;
  selected: boolean;
  /** Whether the name picks the script for the header's run button. */
  choosable: boolean;
  onChoose?: (name: string) => void;
}): ReactElement {
  const nameStyle = useMemo(
    () => (running ? [styles.scriptName, styles.scriptNameActive] : styles.scriptName),
    [running],
  );
  return choosable && onChoose ? (
    <View style={styles.commandChoice}>
      <WorkspaceCommandOption name={name} selected={selected} onSelect={onChoose} />
    </View>
  ) : (
    <Text style={nameStyle} numberOfLines={1}>
      {name}
    </Text>
  );
}

/** What a finished script last printed: one line, or the retained tail when opened. */
function ScriptRowOutput({
  script,
  initiallyOpen,
}: {
  script: WorkspaceScript;
  initiallyOpen: boolean;
}): ReactElement | null {
  const [choice, setChoice] = useState<boolean | null>(null);
  const expanded = choice ?? initiallyOpen;
  const toggle = useCallback(() => setChoice(!expanded), [expanded]);
  if (script.lifecycle === "running" || !script.outputTail) return null;
  return (
    <ScriptOutput
      scriptName={script.scriptName}
      output={script.outputTail}
      expanded={expanded}
      onToggle={toggle}
    />
  );
}

interface ScriptRowProps {
  workspaceId: string;
  script: WorkspaceScript;
  liveTerminalIdSet: Set<string>;
  actions: WorkspaceScriptActions;
  onViewTerminal?: (terminalId: string) => void;
  onOpenUrlInBrowserTab?: (url: string, scriptName?: string) => void;
  onSelect?: (name: string) => void;
  /** The script the header's run button acts on: its last output starts open. */
  isSelected: boolean;
  /** Whether the name picks the script for the header's run button. */
  choosable: boolean;
}

function ScriptRow({
  workspaceId,
  onSelect,
  script,
  liveTerminalIdSet,
  actions,
  onViewTerminal,
  onOpenUrlInBrowserTab,
  isSelected,
  choosable,
}: ScriptRowProps): ReactElement {
  const { t } = useTranslation();
  const isRunning = script.lifecycle === "running";
  const exitCode = script.exitCode ?? null;
  const localLink = actions.resolveLocalLink(script);
  const liveTerminalId =
    script.terminalId && liveTerminalIdSet.has(script.terminalId) ? script.terminalId : null;
  const showExitBadge = !isRunning && exitCode !== null;
  const showTunnelSection =
    actions.supportsTunnels && script.type === "service" && isRunning && script.port !== null;
  const { start, stop, restart } = actions;
  const closeMenu = useDropdownMenuClose();

  const handleOpenService = useCallback(() => {
    if (!localLink) return;
    closeMenu();
    if (onOpenUrlInBrowserTab) onOpenUrlInBrowserTab(localLink.url, script.scriptName);
    else void openServiceUrl(localLink.url, { serverId: actions.serverId });
  }, [actions.serverId, localLink, closeMenu, onOpenUrlInBrowserTab, script.scriptName]);

  const handleFix = useCallback(() => {
    closeMenu();
    actions.fix(script);
  }, [closeMenu, actions, script]);

  const handleView = useCallback(() => {
    if (liveTerminalId) onViewTerminal?.(liveTerminalId);
  }, [liveTerminalId, onViewTerminal]);

  const handleRun = useCallback(() => {
    onSelect?.(script.scriptName);
    start(script.scriptName);
  }, [start, onSelect, script.scriptName]);

  const handleStop = useCallback(() => {
    stop(script.scriptName);
  }, [stop, script.scriptName]);

  const handleRestart = useCallback(() => {
    restart(script.scriptName);
  }, [restart, script.scriptName]);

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

  const openServiceAction = localLink ? (
    <ScriptRowActionButton
      accessibilityLabel={
        onOpenUrlInBrowserTab
          ? t("workspaceChrome.chrome.openNamedInStudio", { name: script.scriptName })
          : t("workspace.scripts.accessibility.openService", { scriptName: script.scriptName })
      }
      testID={`workspace-scripts-open-${script.scriptName}`}
      icon="open"
      onPress={handleOpenService}
      tooltipLabel={
        onOpenUrlInBrowserTab
          ? t("workspaceChrome.chrome.openInStudio")
          : t("workspace.scripts.actions.openService")
      }
    />
  ) : null;

  const lifecycleAction = isRunning ? (
    <ScriptRowActionButton
      accessibilityLabel={t("workspace.scripts.accessibility.stopScript", {
        scriptName: script.scriptName,
      })}
      testID={`workspace-scripts-stop-${script.scriptName}`}
      disabled={actions.isStopPending}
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
      disabled={actions.isStartPending}
      icon="start"
      onPress={handleRun}
      tooltipLabel={t("workspace.scripts.actions.run")}
    />
  );

  return (
    <EventResponsibilityDisclosure
      serverId={actions.serverId ?? ""}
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
            <ScriptIcon script={script} size={14} />
            <ScriptRowName
              name={script.scriptName}
              running={isRunning}
              selected={isSelected}
              choosable={choosable}
              onChoose={onSelect}
            />
            {showExitBadge ? <ExitCodeBadge code={exitCode} /> : null}
            <View style={styles.spacer} />
            <ScriptRowActionButton
              accessibilityLabel={t("workspaceChrome.chrome.askAgentFix", {
                name: script.scriptName,
              })}
              testID={`workspace-scripts-fix-${script.scriptName}`}
              disabled={actions.isFixPending}
              icon="fix"
              onPress={handleFix}
              tooltipLabel={t("workspaceChrome.chrome.askAgentFix", { name: script.scriptName })}
            />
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
                disabled={actions.isStopPending}
                icon="restart"
                onPress={handleRestart}
                tooltipLabel={t("workspace.scripts.actions.restart")}
              />
            ) : null}
            {lifecycleAction}
          </View>
          <ScriptRowOutput script={script} initiallyOpen={isSelected} />
          {content}
          {localLink || showTunnelSection ? (
            <View style={styles.hostList}>
              {localLink ? (
                <ServiceLocalLinkRow
                  target={localLink}
                  scriptName={script.scriptName}
                  onCopy={actions.copyUrl}
                />
              ) : null}
              {showTunnelSection ? <ServiceTunnelRows script={script} actions={actions} /> : null}
            </View>
          ) : null}
          <ServicePublicLinkItem script={script} actions={actions} />
        </View>
      )}
    </EventResponsibilityDisclosure>
  );
}

/**
 * The control the menu hangs from. The wide header splits it: the left part runs the chosen
 * script and the arrow opens the menu.
 */
function ScriptsMenuTrigger({
  split,
  scripts,
  selected,
  actions,
  hideLabels,
}: {
  split: boolean;
  scripts: WorkspaceDescriptor["scripts"];
  selected: WorkspaceScript | undefined;
  actions: WorkspaceScriptActions;
  hideLabels?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const { viewOpen, triggerState } = useWorkspaceViewsMenu();
  const viewDot = useMemo(() => <ViewOpenDot open={viewOpen} />, [viewOpen]);
  const triggerStyle = useCallback(
    ({ hovered, pressed, open }: { hovered: boolean; pressed: boolean; open: boolean }) => [
      styles.splitButtonPrimary,
      (hovered || pressed || open) && styles.splitButtonPrimaryHovered,
    ],
    [],
  );
  if (split) {
    return (
      <WorkspaceCommandTrigger
        selected={selected}
        disabled={!selected}
        pending={actions.isStartPending}
        onRun={actions.start}
        hideLabels={hideLabels}
        arrowState={triggerState}
        arrowAdornment={viewDot}
      />
    );
  }

  // The trigger only says whether anything runs; health is for the rows inside.
  const hasAnyRunning = scripts.some((s) => s.lifecycle === "running");
  const triggerPlayMapping = scriptToneColorMapping(hasAnyRunning ? "running" : "idle");
  const shownName = (selected ?? scripts[0])?.scriptName ?? "";
  const triggerLabel = shownName.length > 14 ? `${shownName.slice(0, 13)}…` : shownName;
  return (
    <DropdownMenuTrigger
      testID="workspace-scripts-button"
      style={triggerStyle}
      accessibilityRole="button"
      accessibilityLabel={t("workspace.scripts.accessibility.trigger")}
      accessibilityState={triggerState}
    >
      <View style={styles.splitButtonContent}>
        <ThemedPlay size={14} uniProps={triggerPlayMapping} {...playFillTransparent} />
        <ViewOpenDot open={viewOpen} />
        {!hideLabels && (
          <Text style={styles.splitButtonText} numberOfLines={1}>
            {triggerLabel}
          </Text>
        )}
        <ThemedChevronDown size={16} uniProps={extraMutedIconColorMapping} />
      </View>
    </DropdownMenuTrigger>
  );
}

export function WorkspaceScriptsButton({
  actions,
  scripts,
  liveTerminalIds = [],
  onViewTerminal,
  onOpenUrlInBrowserTab,
  hideLabels,
  onOpenRemoteDesktop,
  onEditScripts,
  serverId = "",
  workspaceId = "",
  primaryAction = false,
}: WorkspaceScriptsButtonProps): ReactElement | null {
  const { t } = useTranslation();
  const toast = useToast();
  const [refreshingScripts, setRefreshingScripts] = useState(false);
  const refreshScripts = useCallback(async () => {
    if (refreshingScripts || !serverId || !workspaceId) return;
    setRefreshingScripts(true);
    try {
      await getHostRuntimeStore().refreshWorkspaceScripts({ serverId, workspaceId });
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not refresh scripts.", {
        variant: "error",
      });
    } finally {
      setRefreshingScripts(false);
    }
  }, [refreshingScripts, serverId, workspaceId, toast]);
  const { hasViews } = useWorkspaceViewsMenu();
  const { selected, select } = useWorkspaceCommandSelection({ serverId, workspaceId, scripts });
  const liveTerminalIdSet = useMemo(() => new Set(liveTerminalIds), [liveTerminalIds]);

  // A running service with no tunnel yet leads to the provider picker; the row itself is the
  // anchor, so the page content is what the menu switches to.
  const tunnelPages = useMemo<MenuPageDefinition[]>(() => {
    if (!actions.supportsTunnels) return [];
    return scripts
      .filter(
        (script) =>
          script.type === "service" &&
          script.lifecycle === "running" &&
          script.port !== null &&
          !script.tunnel &&
          !actions.isOpeningTunnel(script.scriptName),
      )
      .map((script) => ({
        id: tunnelPageId(script.scriptName),
        title: t("workspace.scripts.tunnel.title"),
        content: <TunnelProvidersPage script={script} actions={actions} />,
      }));
  }, [actions, scripts, t]);

  if (scripts.length === 0 && !hasViews) {
    return null;
  }

  // With nothing to run there is no main action, so the single menu button stays.
  const split = primaryAction && scripts.length > 0;
  const hasOutput = scripts.some((s) => s.lifecycle !== "running" && !!s.outputTail);

  return (
    <View style={styles.row}>
      <View style={styles.splitButton}>
        <DropdownMenu>
          <ScriptsMenuTrigger
            split={split}
            scripts={scripts}
            selected={selected}
            actions={actions}
            hideLabels={hideLabels}
          />
          <DropdownMenuContent
            align="end"
            minWidth={220}
            maxWidth={split ? 400 : 300}
            scrollable={hasOutput}
            maxHeight={hasOutput ? SCRIPT_MENU_MAX_HEIGHT : undefined}
            pages={tunnelPages}
            testID="workspace-scripts-menu"
          >
            {scripts.map((script) => (
              <ScriptRow
                key={script.scriptName}
                workspaceId={workspaceId}
                script={script}
                liveTerminalIdSet={liveTerminalIdSet}
                actions={actions}
                isSelected={selected?.scriptName === script.scriptName}
                choosable={split}
                onSelect={select}
                onViewTerminal={onViewTerminal}
                onOpenUrlInBrowserTab={onOpenUrlInBrowserTab}
              />
            ))}
            {scripts.length > 0 ? <DropdownMenuSeparator /> : null}
            {onOpenRemoteDesktop && !hasViews ? (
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
              leading={refreshScriptsLeading}
              disabled={!serverId || refreshingScripts}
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
            {hasViews ? <DropdownMenuSeparator /> : null}
            <WorkspaceOpenAppMenuItem />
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
    minHeight: MENU_ITEM_HEIGHT,
  },
  scriptName: {
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
    lineHeight: 18,
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foregroundMuted,
  },
  scriptNameActive: {
    color: theme.colors.foreground,
  },
  spacer: {
    flex: 1,
    minWidth: 0,
  },
  commandChoice: {
    flexShrink: 1,
    minWidth: 0,
  },
  // Host sub-rows sit under their service: the localhost address, then its tunnel. Each row
  // carries its own horizontal inset so a row can also be a flyout anchor spanning the surface.
  hostList: {
    marginTop: 2,
  },
  hostRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    paddingVertical: 2,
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
  leadingSlot: {
    width: 14,
    height: 14,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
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
  hostLabelDanger: {
    color: theme.colors.statusDanger,
  },
  iconActionButton: {
    padding: 2,
  },
  tooltipText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.popoverForeground,
  },
}));
