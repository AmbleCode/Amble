import { useCallback, useMemo, useState } from "react";
import { Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import ContainerIcon from "lucide-react-native/icons/container";
import MoreVertical from "lucide-react-native/icons/ellipsis-vertical";
import Trash2 from "lucide-react-native/icons/trash";
import type {
  ContainerAction,
  TemporaryContainerStatus,
} from "@getpaseo/protocol/temporary-containers";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isNative, isWeb } from "@/constants/platform";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import {
  describeContainerState,
  isTemporaryContainer,
  parseContainerHealth,
  type ContainerHealth,
} from "./container-status";
import { useContainerRemaining } from "./use-container-remaining";
import type { ContainerToolView } from "./container-tools-sheet";

const ThemedContainerIcon = withUnistyles(ContainerIcon);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronUp = withUnistyles(ChevronUp);
const ThemedMoreVertical = withUnistyles(MoreVertical);
const ThemedTrash2 = withUnistyles(Trash2);

const mutedMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundMapping = (theme: Theme) => ({ color: theme.colors.foreground });
const destructiveMapping = (theme: Theme) => ({ color: theme.colors.destructive });

function healthVariant(health: ContainerHealth): StatusBadgeVariant {
  if (health === "healthy") return "success";
  if (health === "unhealthy") return "error";
  return "warning";
}

function healthLabelKey(health: ContainerHealth): string {
  if (health === "healthy") return "settings.containers.health.healthy";
  if (health === "unhealthy") return "settings.containers.health.unhealthy";
  return "settings.containers.health.starting";
}

function formatAbsolute(value: string): string {
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return value;
  return new Date(parsed).toLocaleString();
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailItem}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

/** The row's state and health, which never merge into one badge. */
function ContainerBadges({
  container,
  markTemporary,
}: {
  container: TemporaryContainerStatus;
  markTemporary: boolean;
}) {
  const { t } = useTranslation();
  const state = describeContainerState(container.state);
  const health = parseContainerHealth(container.status);
  const stateLabel = state.running ? t("settings.containers.state.running") : state.label;
  return (
    <>
      {stateLabel !== null && stateLabel.length > 0 ? (
        <StatusBadge label={stateLabel} variant={state.running ? "success" : "muted"} />
      ) : null}
      {health !== null ? (
        <StatusBadge label={t(healthLabelKey(health))} variant={healthVariant(health)} />
      ) : null}
      {markTemporary && isTemporaryContainer(container) ? (
        <StatusBadge label={t("settings.containers.temporaryBadge")} />
      ) : null}
    </>
  );
}

function ContainerDetails({ container }: { container: TemporaryContainerStatus }) {
  const { t } = useTranslation();
  return (
    <View style={styles.details} testID={`container-details-${container.id}`}>
      <View style={styles.detailsGrid}>
        <DetailItem label={t("settings.containers.details.image")} value={container.image} />
        <DetailItem label={t("settings.containers.details.id")} value={container.id} />
        {container.command ? (
          <DetailItem label={t("settings.containers.details.command")} value={container.command} />
        ) : null}
        {container.size ? (
          <DetailItem label={t("settings.containers.details.size")} value={container.size} />
        ) : null}
        {container.createdAt ? (
          <DetailItem
            label={t("settings.containers.details.created")}
            value={formatAbsolute(container.createdAt)}
          />
        ) : null}
        {container.expiresAt ? (
          <DetailItem
            label={t("settings.containers.details.expires")}
            value={formatAbsolute(container.expiresAt)}
          />
        ) : null}
        {container.ports ? (
          <DetailItem label={t("settings.containers.details.ports")} value={container.ports} />
        ) : null}
        <DetailItem label={t("settings.containers.details.status")} value={container.status} />
        {container.cpuPercent !== undefined ? (
          <DetailItem
            label={t("settings.containers.details.cpu")}
            value={`${container.cpuPercent.toFixed(2)}%`}
          />
        ) : null}
        {container.memoryUsage ? (
          <DetailItem
            label={t("settings.containers.details.memory")}
            value={
              container.memoryPercent === undefined
                ? container.memoryUsage
                : `${container.memoryUsage} (${container.memoryPercent.toFixed(2)}%)`
            }
          />
        ) : null}
      </View>
    </View>
  );
}

function containerMenuActions(
  container: TemporaryContainerStatus,
  canManage: boolean,
  onAction: unknown,
  onOpenTool: unknown,
  onRequestRemove: unknown,
) {
  const normalizedState = container.state.trim().toLowerCase();
  const isRunning = normalizedState === "running";
  const isPaused = normalizedState === "paused";
  const canOpenTools = canManage && onOpenTool !== undefined;
  const canRunActions = canManage && onAction !== undefined;
  const canStart = canRunActions && !isRunning && !isPaused;
  const canStop = canRunActions && (isRunning || isPaused);
  const canPause = canRunActions && isRunning;
  const canUnpause = canRunActions && isPaused;
  const hasMenu = canRunActions || onRequestRemove !== undefined;
  return { canOpenTools, canRunActions, canStart, canStop, canPause, canUnpause, hasMenu };
}

/** Disclosure chevron, plus the remove menu when the caller owns the container. */
function RowTrailing({
  container,
  isExpanded,
  isHovered,
  isTouchPlatform,
  onRequestRemove,
  onAction,
  onOpenTool,
  canManage,
  isRemoving,
}: {
  container: TemporaryContainerStatus;
  isExpanded: boolean;
  isHovered: boolean;
  isTouchPlatform: boolean;
  onRequestRemove?: (container: TemporaryContainerStatus) => void;
  onAction?: (container: TemporaryContainerStatus, action: ContainerAction) => void;
  onOpenTool?: (container: TemporaryContainerStatus, tool: ContainerToolView) => void;
  canManage: boolean;
  isRemoving: boolean;
}) {
  const { t } = useTranslation();
  const removeIcon = useMemo(
    () => <ThemedTrash2 size={ICON_SIZE.sm} uniProps={destructiveMapping} />,
    [],
  );
  const handleRequestRemove = useCallback(() => {
    onRequestRemove?.(container);
  }, [container, onRequestRemove]);
  const handleAction = useCallback(
    (action: ContainerAction) => {
      onAction?.(container, action);
    },
    [container, onAction],
  );
  const handleOpenTool = useCallback(
    (tool: ContainerToolView) => {
      onOpenTool?.(container, tool);
    },
    [container, onOpenTool],
  );
  const openLogs = useCallback(() => handleOpenTool("logs"), [handleOpenTool]);
  const openInspect = useCallback(() => handleOpenTool("inspect"), [handleOpenTool]);
  const openExec = useCallback(() => handleOpenTool("exec"), [handleOpenTool]);
  const openFiles = useCallback(() => handleOpenTool("files"), [handleOpenTool]);
  const startContainer = useCallback(() => handleAction("start"), [handleAction]);
  const stopContainer = useCallback(() => handleAction("stop"), [handleAction]);
  const restartContainer = useCallback(() => handleAction("restart"), [handleAction]);
  const pauseContainer = useCallback(() => handleAction("pause"), [handleAction]);
  const unpauseContainer = useCallback(() => handleAction("unpause"), [handleAction]);
  const removeContainer = useCallback(() => handleAction("remove"), [handleAction]);
  const { canOpenTools, canRunActions, canStart, canStop, canPause, canUnpause, hasMenu } =
    containerMenuActions(container, canManage, onAction, onOpenTool, onRequestRemove);

  return (
    <View style={styles.trailing}>
      {isExpanded ? (
        <ThemedChevronUp size={ICON_SIZE.sm} uniProps={mutedMapping} />
      ) : (
        <ThemedChevronDown
          size={ICON_SIZE.sm}
          uniProps={isHovered || isTouchPlatform ? foregroundMapping : mutedMapping}
        />
      )}
      {hasMenu && !isRemoving ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("settings.containers.actions", { name: container.name })}
            style={styles.menuTrigger}
            testID={`container-actions-${container.id}`}
          >
            <ThemedMoreVertical size={ICON_SIZE.sm} uniProps={mutedMapping} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" width={220}>
            {canOpenTools ? (
              <DropdownMenuItem onSelect={openLogs}>
                {t("settings.containers.tools.logs")}
              </DropdownMenuItem>
            ) : null}
            {canOpenTools ? (
              <DropdownMenuItem onSelect={openInspect}>
                {t("settings.containers.tools.inspect")}
              </DropdownMenuItem>
            ) : null}
            {canOpenTools ? (
              <DropdownMenuItem onSelect={openExec}>
                {t("settings.containers.tools.exec")}
              </DropdownMenuItem>
            ) : null}
            {canOpenTools ? (
              <DropdownMenuItem onSelect={openFiles}>
                {t("settings.containers.tools.files")}
              </DropdownMenuItem>
            ) : null}
            {canStart ? (
              <DropdownMenuItem onSelect={startContainer}>
                {t("settings.containers.manage.start")}
              </DropdownMenuItem>
            ) : null}
            {canStop ? (
              <DropdownMenuItem onSelect={stopContainer}>
                {t("settings.containers.manage.stop")}
              </DropdownMenuItem>
            ) : null}
            {canStop ? (
              <DropdownMenuItem onSelect={restartContainer}>
                {t("settings.containers.manage.restart")}
              </DropdownMenuItem>
            ) : null}
            {canPause ? (
              <DropdownMenuItem onSelect={pauseContainer}>
                {t("settings.containers.manage.pause")}
              </DropdownMenuItem>
            ) : null}
            {canUnpause ? (
              <DropdownMenuItem onSelect={unpauseContainer}>
                {t("settings.containers.manage.unpause")}
              </DropdownMenuItem>
            ) : null}
            {canRunActions ? (
              <DropdownMenuItem
                destructive
                leading={removeIcon}
                onSelect={removeContainer}
                testID={`container-manage-remove-${container.id}`}
              >
                {t("settings.containers.remove.menu")}
              </DropdownMenuItem>
            ) : null}
            {onRequestRemove !== undefined ? (
              <DropdownMenuItem
                destructive
                leading={removeIcon}
                onSelect={handleRequestRemove}
                testID={`container-remove-${container.id}`}
              >
                {t("settings.containers.remove.menu")}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </View>
  );
}

/**
 * One container on the selected computer. Pressing the row reveals the details
 * this host already reports; temporary rows also carry the remove action, which
 * keeps its confirmation. Health is shown only when the runtime's own status text
 * reports it — a missing health check never gets a badge.
 *
 * Hover follows docs/hover.md: a plain View tracks the pointer, the press lives on
 * a separate inner Pressable, and the kebab stays mounted inside it.
 */
export function ContainerRow({
  container,
  showBorder,
  markTemporary,
  isRemoving,
  onRequestRemove,
  onAction,
  onOpenTool,
  canManage = false,
}: {
  container: TemporaryContainerStatus;
  showBorder: boolean;
  /** True on the running list, where the Amble-created subset is called out. */
  markTemporary: boolean;
  isRemoving: boolean;
  onRequestRemove?: (container: TemporaryContainerStatus) => void;
  onAction?: (container: TemporaryContainerStatus, action: ContainerAction) => void;
  onOpenTool?: (container: TemporaryContainerStatus, tool: ContainerToolView) => void;
  canManage?: boolean;
}) {
  const { t } = useTranslation();
  const isTouchPlatform = useIsCompactFormFactor() || isNative;
  const [isHovered, setIsHovered] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  const handlePointerEnter = useCallback(() => setIsHovered(true), []);
  const handlePointerLeave = useCallback(() => setIsHovered(false), []);
  const handleToggle = useCallback(() => setIsExpanded((previous) => !previous), []);
  // React Native Web filters the title prop; set it on the mounted text element.
  const setNameTitle = useCallback(
    (node: unknown) => {
      if (isWeb && node instanceof HTMLElement) node.title = container.name;
    },
    [container.name],
  );

  const remaining = useContainerRemaining(container.expiresAt);
  const rowAccessibilityLabel = t("settings.containers.details.toggle", {
    name: container.name,
  });
  const accessibilityState = useMemo(() => ({ expanded: isExpanded }), [isExpanded]);

  return (
    <View testID={`container-row-${container.id}`}>
      <View
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        style={[styles.row, showBorder && styles.rowBorder, isHovered && styles.rowActive]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityState={accessibilityState}
          accessibilityLabel={rowAccessibilityLabel}
          onPress={handleToggle}
          style={styles.rowDisclosure}
        >
          <ThemedContainerIcon size={ICON_SIZE.md} uniProps={mutedMapping} style={styles.rowIcon} />
          <View style={styles.rowBody}>
            <Text
              style={styles.name}
              numberOfLines={2}
              accessibilityLabel={container.name}
              ref={setNameTitle}
            >
              {container.name}
            </Text>
            <Text style={styles.image} numberOfLines={1}>
              {container.image}
            </Text>
            <View style={styles.metaRow}>
              <ContainerBadges container={container} markTemporary={markTemporary} />
              {remaining !== null ? (
                <Text style={styles.metaText} numberOfLines={1}>
                  {remaining}
                </Text>
              ) : null}
              {container.ports ? (
                <Text style={styles.metaText} numberOfLines={1}>
                  {container.ports}
                </Text>
              ) : null}
            </View>
          </View>
        </Pressable>
        <RowTrailing
          container={container}
          isExpanded={isExpanded}
          isHovered={isHovered}
          isTouchPlatform={isTouchPlatform}
          onRequestRemove={onRequestRemove}
          onAction={onAction}
          onOpenTool={onOpenTool}
          canManage={canManage}
          isRemoving={isRemoving}
        />
      </View>
      {isExpanded ? <ContainerDetails container={container} /> : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[4],
  },
  rowBorder: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  rowActive: {
    backgroundColor: theme.colors.surface2,
  },
  rowDisclosure: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
  },
  rowIcon: {
    flexShrink: 0,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[1],
  },
  name: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
  },
  image: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
    marginTop: theme.spacing[1],
  },
  metaText: {
    flexShrink: 1,
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  trailing: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    flexShrink: 0,
  },
  menuTrigger: {
    padding: 2,
    borderRadius: theme.borderRadius.base,
  },
  details: {
    paddingHorizontal: theme.spacing[4],
    paddingBottom: theme.spacing[4],
  },
  detailsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: theme.spacing[6],
    rowGap: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[3],
  },
  detailItem: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 160,
    minWidth: 0,
    gap: 2,
  },
  detailLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  detailValue: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
  },
}));
