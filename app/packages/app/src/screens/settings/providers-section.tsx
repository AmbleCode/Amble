import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "expo-router";
import type { TFunction } from "i18next";
import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";
import { LYRE_ROUTING_PROVIDER_ID } from "@getpaseo/protocol/amble-routing";
import { useHostedProviderSettings } from "@/features/providers/hosted/settings";
import type { HostedProvider } from "@/features/providers/hosted/state";
import {
  hostedProviderHint,
  hostedVendorName,
  type HostedCatalogEntry,
} from "@/features/providers/hosted/vendors";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type PressableStateCallbackType,
} from "react-native";
import { StyleSheet, useUnistyles } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useToast } from "@/contexts/toast-api-context";
import { useSectionContentReport } from "@/features/navigation/settings-timing";
import { settingsStyles } from "@/styles/settings";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { selectHostFeature, useHostFeature } from "@/runtime/host-features";
import { useSessionStore } from "@/stores/session-store";
import { useProvidersSnapshot } from "@/hooks/use-providers-snapshot";
import { useProviderInstallation } from "@/components/provider-installation";
import {
  ProviderCopiesSection,
  readRowSummary,
  type ProviderSheetFrame,
} from "@/provider-settings";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { buildProviderDefinitions } from "@/utils/provider-definitions";
import {
  buildAcpProviderConfigPatch,
  getAcpProviderCatalog,
  type AcpProviderCatalogItem,
} from "@/hooks/use-acp-provider-catalog";
import { ProviderCatalogList } from "@/components/provider-catalog-list";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { useProviderIcon } from "@/components/provider-icons";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { SkeletonPulse, useSkeletonPulse } from "@/components/ui/skeleton";

import { Switch } from "@/components/ui/switch";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSettingsCardStyle } from "@/components/settings/card-style";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import {
  THIRD_PARTY_AI_INTRO,
  ThirdPartyAiConsentSection,
  requiresThirdPartyAiConsent,
} from "@/features/safety/third-party-ai-consent";
import { isMacAppStoreDesktop } from "@/features/host-presence/host-distribution";
import { DirectProviderConnections } from "@/features/connections/direct-provider-connections";
import { LocalModelHelp, ProviderSetupSheet } from "@/features/providers/provider-setup";
import { keepsMissingAgentRow } from "@/features/providers/credential-pool/missing-agent";
import { groupLocalModelProviders } from "@/features/models/local-models/provider-groups";
import { useProviderSettingsStore } from "@/stores/provider-settings-store";
import { confirmDialog } from "@/utils/confirm-dialog";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { filterSelectableModels } from "@/provider-selection/model-catalog";
import ChevronRight from "lucide-react-native/icons/chevron-right";
import Cloud from "lucide-react-native/icons/cloud";
import MoreHorizontal from "lucide-react-native/icons/ellipsis";
import Server from "lucide-react-native/icons/server";
import Trash2 from "lucide-react-native/icons/trash";
import { withoutRetiredHostedProviders } from "@/features/models/retired-hosted-models";
import { addCatalogProvider } from "./provider-add-request";
import { ProviderCatalogBoundary } from "./provider-catalog-boundary";

type ProviderDefinition = ReturnType<typeof buildProviderDefinitions>[number];
type ProviderEntry = NonNullable<ReturnType<typeof useProvidersSnapshot>["entries"]>[number];

type StatusTone = "success" | "warning" | "danger" | "muted" | "loading";

interface ProviderStatus {
  tone: StatusTone;
  label: string;
  modelCount: number | null;
}

/**
 * Readiness only. Enablement is a separate control (the switch) and must not overwrite the
 * readiness text.
 *
 * The host seeds a disabled provider as `status: "unavailable"` and skips discovery, so an
 * unavailable disabled entry is UNKNOWN readiness, not evidence that installation is missing.
 * A disabled provider that was last reported ready still reads Available.
 */
function getProviderStatus(
  status: string,
  modelCount: number,
  enabled: boolean,
  t: TFunction,
  notInstalled = false,
): ProviderStatus {
  if (status === "loading") {
    return {
      tone: "loading",
      label: t("settings.providers.statuses.loading"),
      modelCount: null,
    };
  }
  if (status === "error") {
    return {
      tone: "danger",
      label: t("settings.providers.statuses.error"),
      modelCount: null,
    };
  }
  if (status === "ready") {
    return {
      tone: "success",
      label: t("settings.providers.statuses.available"),
      modelCount: modelCount > 0 ? modelCount : null,
    };
  }
  if (!enabled && !notInstalled) {
    return {
      tone: "muted",
      label: t("settings.providers.statuses.notCheckedWhileDisabled"),
      modelCount: null,
    };
  }
  return {
    tone: "warning",
    label: t(
      notInstalled
        ? "settings.providers.statuses.notInstalled"
        : "settings.providers.statuses.unavailable",
    ),
    modelCount: null,
  };
}

/**
 * Only an enabled provider can be inferred to need setup. A disabled provider whose readiness was
 * never checked must not claim a missing installation or offer Set up; the whole row still opens
 * the existing setup owner.
 */
function providerNeedsSetup(status: ProviderStatus, enabled: boolean): boolean {
  return enabled && (status.tone === "warning" || status.tone === "danger");
}

function isCodexDirectKey(entry: ProviderEntry, config: MutableDaemonConfig | null): boolean {
  const provider = config?.providers[entry.provider];
  const params = provider?.params;
  return (
    provider?.extends === "codex" &&
    typeof params === "object" &&
    params !== null &&
    "ambleDirectKey" in params &&
    params.ambleDirectKey === true &&
    (!("ambleDirectKeyProvider" in params) ||
      params.ambleDirectKeyProvider === undefined ||
      params.ambleDirectKeyProvider === null ||
      params.ambleDirectKeyProvider === "codex")
  );
}

interface ProviderRowProps {
  serverId: string;
  def: ProviderDefinition;
  entry: ProviderEntry;
  enabled: boolean;
  isToggling: boolean;
  isRemoving: boolean;
  canRemove: boolean;
  isFirst: boolean;
  isCodexKey: boolean;
  onPress: (providerId: string) => void;
  onSetup: (providerId: string) => void;
  onToggleEnabled: (providerId: string, enabled: boolean) => void;
  onRemove: (providerId: string, providerLabel: string) => void;
}

function stopPressInPropagation(event: GestureResponderEvent) {
  event.stopPropagation();
}

interface ProviderActionsMenuProps {
  providerId: string;
  providerLabel: string;
  isRemoving: boolean;
  iconSize: number;
  foregroundColor: string;
  foregroundMutedColor: string;
  dangerColor: string;
  onRemove: (providerId: string, providerLabel: string) => void;
}

function ProviderActionsMenu({
  providerId,
  providerLabel,
  isRemoving,
  iconSize,
  foregroundColor,
  foregroundMutedColor,
  dangerColor,
  onRemove,
}: ProviderActionsMenuProps) {
  const { t } = useTranslation();
  const handleRemove = useCallback(() => {
    onRemove(providerId, providerLabel);
  }, [onRemove, providerId, providerLabel]);
  const triggerStyle = useCallback(
    ({
      pressed,
      hovered,
      open,
    }: PressableStateCallbackType & { hovered?: boolean; open?: boolean }) => [
      styles.menuButton,
      (hovered || open) && styles.menuButtonHovered,
      pressed && styles.menuButtonPressed,
    ],
    [],
  );
  const trashLeading = useMemo(() => <Trash2 size={16} color={dangerColor} />, [dangerColor]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={isRemoving}
        hitSlop={8}
        onPressIn={stopPressInPropagation}
        style={triggerStyle}
        accessibilityRole="button"
        accessibilityLabel={t("settings.providers.actions.menu", {
          name: providerLabel,
        })}
        testID={`provider-actions-${providerId}`}
      >
        {({ hovered, open }) => (
          <MoreHorizontal
            size={iconSize}
            color={hovered || open ? foregroundColor : foregroundMutedColor}
          />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" width={220}>
        <DropdownMenuItem
          destructive
          leading={trashLeading}
          onSelect={handleRemove}
          status={isRemoving ? "pending" : "idle"}
          pendingLabel={t("settings.providers.actions.removing")}
          testID={`provider-remove-${providerId}`}
        >
          {t("settings.providers.actions.remove")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const SKELETON_ROW_KEYS = [0, 1, 2, 3].map((index) => `provider-skeleton-row-${index}`);

function ProviderRowsSkeleton() {
  const { t } = useTranslation();
  const pulse = useSkeletonPulse();
  const cardStyle = useSettingsCardStyle();
  return (
    <View
      style={cardStyle}
      accessibilityLabel={t("settings.providers.loading")}
      testID="providers-skeleton"
    >
      {SKELETON_ROW_KEYS.map((key, index) => (
        <View
          key={key}
          style={[settingsStyles.row, index > 0 && settingsStyles.rowBorder, styles.row]}
        >
          <View style={styles.rowContent}>
            <SkeletonPulse pulse={pulse} style={styles.skeletonIcon} />
            <SkeletonPulse pulse={pulse} style={styles.skeletonTitle} />
          </View>
          <SkeletonPulse pulse={pulse} style={styles.skeletonSwitch} />
        </View>
      ))}
    </View>
  );
}

const EMPTY_IDS: ReadonlySet<string> = new Set();
const OPTIMISTIC_SETTLE_MS = 5000;

function providerRowStyle(isFirst: boolean, hovered: boolean, pressed: boolean) {
  return [
    settingsStyles.row,
    !isFirst && settingsStyles.rowBorder,
    styles.row,
    hovered && styles.rowHovered,
    pressed && styles.rowPressed,
  ];
}

/**
 * What the row says is wrong. A failed update leaves the provider's snapshot healthy, so the row
 * reads that one from the installation.
 */
function useProviderRowError(
  serverId: string,
  provider: string,
  entry: Parameters<typeof readRowSummary>[0],
): { rowError: string | null; updateFailed: boolean } {
  const { t } = useTranslation();
  const installation = useProviderInstallation({
    serverId,
    provider,
    visible: true,
  });
  const summary = readRowSummary(entry, installation);
  if (entry.status === "error" && typeof entry.error === "string" && entry.error.trim()) {
    return { rowError: entry.error.trim(), updateFailed: false };
  }
  if (summary.kind !== "failing") return { rowError: null, updateFailed: false };
  return {
    rowError: summary.message ?? t("settings.providers.diagnostic.unknownError"),
    updateFailed: true,
  };
}

function ProviderRow({
  serverId,
  def,
  entry,
  enabled,
  isToggling,
  isRemoving,
  canRemove,
  isFirst,
  isCodexKey,
  onPress,
  onSetup,
  onToggleEnabled,
  onRemove,
}: ProviderRowProps) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const isCompact = useIsCompactFormFactor();
  const ProviderIcon = useProviderIcon(isCodexKey ? "codex" : def.id, serverId);
  const label = isCodexKey ? `Codex - Key: ${def.label}` : def.label;
  const modelCount = filterSelectableModels(entry.models ?? null)?.length ?? 0;
  // Amble Routing is a routing list over other connections; it has no enabled state of its own.
  const isRoutingProvider = def.id === LYRE_ROUTING_PROVIDER_ID;
  const providerStatus = getProviderStatus(
    entry.status,
    modelCount,
    enabled,
    t,
    entry.notInstalled,
  );

  const { rowError, updateFailed } = useProviderRowError(serverId, def.id, entry);

  const handlePress = useCallback(() => {
    onPress(def.id);
  }, [def.id, onPress]);
  const handleSetupPress = useCallback(
    (event: GestureResponderEvent) => {
      event.stopPropagation();
      onSetup(def.id);
    },
    [def.id, onSetup],
  );
  const handleRoutingSwitch = useCallback(() => {
    onSetup(def.id);
  }, [def.id, onSetup]);
  const handleToggleValueChange = useCallback(
    (value: boolean) => {
      onToggleEnabled(def.id, value);
    },
    [def.id, onToggleEnabled],
  );
  // The row's trailing controls are buttons, so the row itself cannot be a <button>: hover and
  // pressed state live on a plain View and only the leading content is the row's Pressable
  // (docs/hover.md).
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);
  const handlePressIn = useCallback(() => setPressed(true), []);
  const handlePressOut = useCallback(() => setPressed(false), []);

  return (
    <View
      style={providerRowStyle(isFirst, hovered, pressed)}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      <Pressable
        style={styles.rowPressable}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        accessibilityRole="button"
        accessibilityLabel={t("settings.providers.providerDetails", {
          name: label,
        })}
        testID={`provider-row-${def.id}`}
      >
        <View style={styles.rowContent}>
          <ChevronRight
            size={theme.iconSize.sm}
            color={hovered ? theme.colors.foreground : theme.colors.foregroundMuted}
          />
          <ProviderIcon size={theme.iconSize.md} color={theme.colors.foreground} />
          <View style={styles.textColumn}>
            <View style={styles.titleRow}>
              <Text style={settingsStyles.rowTitle} numberOfLines={1}>
                {label}
              </Text>
              {!enabled ? (
                <Text style={styles.disabledLabel}>
                  {t("settings.providers.statuses.disabled")}
                </Text>
              ) : null}
              {!isCompact ? <Text style={styles.separator}>·</Text> : null}
              <StatusIndicator status={providerStatus} />
              {updateFailed ? (
                <View style={styles.errorDot} testID="settings-row-error-dot" />
              ) : null}
            </View>
            {rowError && !isCompact ? (
              <Text style={styles.errorText} numberOfLines={3}>
                {rowError}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
      {/* The menu leads the switch, so every switch sits on the row's right edge without
          rows that have no menu reserving room for one. */}
      <View style={styles.trailingControls}>
        {providerNeedsSetup(providerStatus, enabled) && !isRoutingProvider ? (
          <Button
            variant="secondary"
            size="sm"
            onPress={handleSetupPress}
            onPressIn={stopPressInPropagation}
            accessibilityLabel={t("settings.providers.actions.setUpNamed", {
              name: label,
            })}
            testID={`provider-setup-${def.id}`}
          >
            {t("settings.providers.actions.setUp")}
          </Button>
        ) : null}
        {canRemove ? (
          <ProviderActionsMenu
            providerId={def.id}
            providerLabel={label}
            isRemoving={isRemoving}
            iconSize={theme.iconSize.sm}
            foregroundColor={theme.colors.foreground}
            foregroundMutedColor={theme.colors.foregroundMuted}
            dangerColor={theme.colors.statusDanger}
            onRemove={onRemove}
          />
        ) : null}
        {/* Routing has no enabled state of its own: it is on when the saved routing list can
            run a request. Flipping it opens the Routing page, where the list is managed. */}
        <Switch
          value={isRoutingProvider ? providerStatus.tone === "success" : enabled}
          onValueChange={isRoutingProvider ? handleRoutingSwitch : handleToggleValueChange}
          disabled={isToggling || isRemoving}
          accessibilityLabel={t("settings.providers.enableProvider", {
            name: label,
          })}
        />
      </View>
    </View>
  );
}

function hostedTone(provider: HostedProvider, connectorEnabled: boolean): StatusTone {
  if (!connectorEnabled || provider.paused || !provider.enabled) return "muted";
  if (provider.lastError) return "danger";
  return provider.lastSeenAt ? "success" : "warning";
}

/** A hosted agent's row in the provider list: same shape and switch as every other provider. */
function HostedProviderRow({
  item,
  connectorEnabled,
  isFirst,
  isToggling,
  onPress,
  onToggleEnabled,
}: {
  item: HostedProvider;
  connectorEnabled: boolean;
  isFirst: boolean;
  isToggling: boolean;
  onPress: (botId: string) => void;
  onToggleEnabled: (botId: string, enabled: boolean) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const handlePress = useCallback(() => onPress(item.id), [item.id, onPress]);
  const handleToggle = useCallback(
    (value: boolean) => onToggleEnabled(item.id, value),
    [item.id, onToggleEnabled],
  );
  const vendorName = hostedVendorName(item.vendor);
  const hint = hostedProviderHint(item, connectorEnabled);
  const status: ProviderStatus = {
    tone: hostedTone(item, connectorEnabled),
    // A provider left with its default name already says what it is.
    label: item.name === vendorName ? hint : `${vendorName} · ${hint}`,
    modelCount: null,
  };
  return (
    <View style={providerRowStyle(isFirst, false, false)}>
      <Pressable
        style={styles.rowPressable}
        onPress={handlePress}
        accessibilityRole="button"
        accessibilityLabel={t("settings.providers.providerDetails", {
          name: item.name,
        })}
        testID={`hosted-provider-${item.id}`}
      >
        <View style={styles.rowContent}>
          <ChevronRight size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
          <Cloud size={theme.iconSize.md} color={theme.colors.foreground} />
          <View style={styles.textColumn}>
            <View style={styles.titleRow}>
              <Text style={settingsStyles.rowTitle} numberOfLines={1}>
                {item.name}
              </Text>
              <StatusIndicator status={status} />
            </View>
          </View>
        </View>
      </Pressable>
      <View style={styles.trailingControls}>
        <Switch
          value={item.enabled && !item.paused}
          disabled={isToggling || !item.enabled}
          onValueChange={handleToggle}
          accessibilityLabel={t("settings.providers.enableProvider", {
            name: item.name,
          })}
        />
      </View>
    </View>
  );
}

interface SoftwareEntry {
  provider: string;
  localEndpointKey?: string;
  status: string;
  def: ProviderDefinition;
  entry: ProviderEntry;
}

interface LocalEndpointSoftwareGroupProps {
  members: SoftwareEntry[];
  serverId: string;
  first: boolean;
  pendingProviderIds: ReadonlySet<string>;
  removingProviderId: string | null;
  supportsProviderRemoval: boolean;
  config: MutableDaemonConfig | null;
  onPress: (providerId: string) => void;
  onSetup: (providerId: string) => void;
  onToggleEnabled: (providerId: string, enabled: boolean) => void;
  onRemove: (providerId: string, label: string) => void;
}

/** Local providers that share one endpoint read as one row that expands to its models. */
function LocalEndpointSoftwareGroup({
  members,
  serverId,
  first,
  pendingProviderIds,
  removingProviderId,
  supportsProviderRemoval,
  config,
  onPress,
  onSetup,
  onToggleEnabled,
  onRemove,
}: LocalEndpointSoftwareGroupProps) {
  const { theme } = useUnistyles();
  const [open, setOpen] = useState(false);
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  const toggle = useCallback(() => setOpen((current) => !current), []);
  const modelCount = members.reduce(
    (sum, member) => sum + (filterSelectableModels(member.entry.models ?? null)?.length ?? 0),
    0,
  );
  const states = members.map((member) =>
    member.entry.enabled === false ? "disabled" : member.entry.status,
  );
  const distinct = [...new Set(states)];
  const status =
    distinct.length === 1
      ? `${distinct[0]![0]!.toUpperCase()}${distinct[0]!.slice(1)}`
      : states
          .map((state) => `${states.filter((value) => value === state).length} ${state}`)
          .filter((value, index, all) => all.indexOf(value) === index)
          .join(" · ");
  return (
    <View style={!first ? settingsStyles.rowBorder : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${members[0]!.def.label} endpoint models`}
        accessibilityState={accessibilityState}
        onPress={toggle}
        style={[settingsStyles.row, styles.row]}
        testID={`agent-local-endpoint-${members[0]!.provider}`}
      >
        <View style={styles.rowContent}>
          <View style={open ? styles.detailsChevronOpen : undefined}>
            <ChevronRight size={theme.iconSize.sm} color={theme.colors.foregroundMuted} />
          </View>
          <Server size={theme.iconSize.md} color={theme.colors.foreground} />
          <View style={styles.textColumn}>
            <Text style={settingsStyles.rowTitle} numberOfLines={1}>
              {members[0]!.def.label}
            </Text>
            <Text style={styles.statusLabel}>
              {status} · {modelCount} {modelCount === 1 ? "model" : "models"}
            </Text>
          </View>
        </View>
      </Pressable>
      {open
        ? members.map(({ def, entry }) => (
            <ProviderRow
              key={def.id}
              serverId={serverId}
              def={def}
              entry={entry}
              enabled={entry.enabled ?? true}
              isToggling={pendingProviderIds.has(def.id)}
              isRemoving={removingProviderId === def.id}
              canRemove={supportsProviderRemoval && entry.source === "custom"}
              isFirst={false}
              isCodexKey={isCodexDirectKey(entry, config)}
              onPress={onPress}
              onSetup={onSetup}
              onToggleEnabled={onToggleEnabled}
              onRemove={onRemove}
            />
          ))
        : null}
    </View>
  );
}

function getDotColor(tone: StatusTone, theme: ReturnType<typeof useUnistyles>["theme"]): string {
  switch (tone) {
    case "success":
      return theme.colors.statusSuccess;
    case "warning":
      return theme.colors.statusWarning;
    case "danger":
      return theme.colors.statusDanger;
    default:
      return theme.colors.foregroundMuted;
  }
}

/**
 * Readiness text is always shown, on desktop and compact, so the state never depends on a
 * colour dot alone. Enablement is rendered separately by the row.
 */
function StatusIndicator({ status }: { status: ProviderStatus }) {
  const { t } = useTranslation();
  const { theme } = useUnistyles();
  const dotStyle = useMemo(
    () => [styles.statusDot, { backgroundColor: getDotColor(status.tone, theme) }],
    [status.tone, theme],
  );

  return (
    <View style={styles.statusRow}>
      {status.tone === "loading" ? (
        <LoadingSpinner size={10} color={theme.colors.foregroundMuted} />
      ) : (
        <View style={dotStyle} />
      )}
      <Text style={styles.statusLabel}>{status.label}</Text>
      {status.modelCount !== null ? (
        <>
          <Text style={styles.separator}>·</Text>
          <Text style={styles.statusLabel}>
            {status.modelCount === 1
              ? t("settings.providers.models.one")
              : t("settings.providers.models.many", {
                  count: status.modelCount,
                })}
          </Text>
        </>
      ) : null}
    </View>
  );
}

export interface ProvidersSectionProps {
  serverId: string;
}

/**
 * Where models come from. Routing/account providers and the third-party AI consent keep
 * their own state and authority; Connections only composes the existing owners.
 */
export function ProviderConnectionsSection({ serverId }: ProvidersSectionProps) {
  const [listed, setListed] = useState<readonly string[]>([]);
  return (
    <>
      <DirectProviderConnections key={serverId} serverId={serverId} onAccountsListed={setListed} />
      <ProviderCopiesSection
        key={`copies:${serverId}`}
        serverId={serverId}
        listedAsAccounts={listed}
      />

      {/* Guideline 5.1.2(i) and Google Play's User Data policy: name each third-party
          AI provider and let the user turn sharing on and off. Off by default; send
          paths re-check at share time. Renders only where a store requires it. */}
      {requiresThirdPartyAiConsent && isMacAppStoreDesktop() ? (
        <SettingsSection
          title="Third-party AI"
          info={THIRD_PARTY_AI_INTRO}
          testID="third-party-ai-consent-section"
        >
          <ThirdPartyAiConsentSection serverId={serverId} />
        </SettingsSection>
      ) : null}
    </>
  );
}

interface AgentSoftwareSectionProps extends ProvidersSectionProps {
  /** A row that shares the card with the Local models row, above it. */
  children?: ReactNode;
  /** The size the detail and catalog sheets take, from a surface they should cover. */
  sheetFrame?: ProviderSheetFrame;
}

/** The catalog sheet's header and size: its own, or those of the surface it should cover. */
function useCatalogSheetProps(frame: ProviderSheetFrame | undefined, onClose: () => void) {
  const { t } = useTranslation();
  return useMemo(() => {
    const back = frame?.returns
      ? {
          onPress: onClose,
          accessibilityLabel: t("settings.providers.detail.backToProviders"),
        }
      : undefined;
    const header: SheetHeader = { title: t("providerCatalog.title"), back };
    return {
      header,
      showCloseButton: !back,
      snapPoints: frame?.snapPoints,
      desktopMaxWidth: frame?.desktopMaxWidth ?? 700,
      desktopHeight: frame?.desktopHeight,
    };
  }, [frame, onClose, t]);
}

/**
 * Configured agent software and the browse catalog. It lists installed providers with their
 * readiness and actions and keeps the install catalog behind Browse so the default page stays
 * short. It owns no credential or model state; Set up opens the existing provider-setup owner.
 */
export function AgentSoftwareSection({
  serverId,
  children,
  sheetFrame,
}: AgentSoftwareSectionProps) {
  return (
    <HostAgentSoftwareSection key={serverId} serverId={serverId} sheetFrame={sheetFrame}>
      {children}
    </HostAgentSoftwareSection>
  );
}

/** Each selected computer owns a separate installation and setup generation. */
function HostAgentSoftwareSection({ serverId, children, sheetFrame }: AgentSoftwareSectionProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const cardStyle = useSettingsCardStyle();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supportsProviderRemoval = useHostFeature(serverId, "providerRemoval");
  const { entries: snapshotEntries, isLoading, refresh } = useProvidersSnapshot(serverId);
  const hosted = useHostedProviderSettings(serverId);
  useSectionContentReport("agentSoftware", isLoading ? "loading" : "ready");
  const { config, patchConfig } = useDaemonConfig(serverId);
  const openProviderSettings = useProviderSettingsStore((state) => state.open);
  const router = useRouter();
  const [setupProvider, setSetupProvider] = useState<string | null>(null);
  const [pendingProviderIds, setPendingProviderIds] = useState<ReadonlySet<string>>(EMPTY_IDS);
  // Requested switch positions shown until the host snapshot catches up or the host rejects.
  const [optimisticEnabled, setOptimisticEnabled] = useState<Readonly<Record<string, boolean>>>({});
  const toggleInFlightRef = useRef<Set<string>>(new Set());
  const optimisticTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  useEffect(() => {
    const timers = optimisticTimersRef.current;
    return () => {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
    };
  }, []);
  const entries = useMemo(() => {
    if (!snapshotEntries || Object.keys(optimisticEnabled).length === 0) return snapshotEntries;
    return snapshotEntries.map((entry) =>
      entry.provider in optimisticEnabled
        ? { ...entry, enabled: optimisticEnabled[entry.provider] }
        : entry,
    );
  }, [snapshotEntries, optimisticEnabled]);
  // Settled requests hand the switch back to the snapshot once it reflects the request.
  useEffect(() => {
    if (!snapshotEntries) return;
    setOptimisticEnabled((current) => {
      let next: Record<string, boolean> | null = null;
      for (const [id, value] of Object.entries(current)) {
        if (toggleInFlightRef.current.has(id)) continue;
        const entry = snapshotEntries.find((candidate) => candidate.provider === id);
        if (!entry || (entry.enabled ?? true) === value) {
          next ??= { ...current };
          delete next[id];
        }
      }
      return next ?? current;
    });
  }, [snapshotEntries, pendingProviderIds]);
  const [removingProviderId, setRemovingProviderId] = useState<string | null>(null);
  const removingProviderIdRef = useRef<string | null>(null);
  const [installingProviderId, setInstallingProviderId] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const installRequestRef = useRef<AbortController | null>(null);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState("");
  useEffect(
    () => () => {
      installRequestRef.current?.abort();
      installRequestRef.current = null;
    },
    [],
  );
  useEffect(() => {
    if (isConnected) return;
    installRequestRef.current?.abort();
    installRequestRef.current = null;
    setInstallingProviderId(null);
  }, [isConnected]);
  const openCatalog = useCallback(() => setCatalogOpen(true), []);
  const closeCatalog = useCallback(() => {
    installRequestRef.current?.abort();
    installRequestRef.current = null;
    setInstallingProviderId(null);
    setInstallError(null);
    setCatalogOpen(false);
  }, []);
  const catalogOpenState = useMemo(() => ({ expanded: catalogOpen }), [catalogOpen]);

  const providerDefinitions = useMemo(
    () =>
      buildProviderDefinitions(
        withoutRetiredHostedProviders(entries)?.filter(
          (entry) => !entry.notInstalled || keepsMissingAgentRow(entry, entries ?? []),
        ),
      ),
    [entries],
  );
  const missingSoftware = useMemo(
    () =>
      (entries ?? []).filter(
        (entry) => entry.notInstalled === true && !keepsMissingAgentRow(entry, entries ?? []),
      ),
    [entries],
  );
  const softwareGroups = useMemo(
    () =>
      groupLocalModelProviders(
        providerDefinitions.flatMap((def) => {
          const entry = entries?.find((candidate) => candidate.provider === def.id);
          return entry
            ? [
                {
                  provider: def.id,
                  localEndpointKey: entry.localEndpointKey,
                  status: entry.status,
                  def,
                  entry,
                },
              ]
            : [];
        }),
        () => serverId,
      ),
    [entries, providerDefinitions, serverId],
  );
  const hasServer = serverId.length > 0;

  /** Config owns derived providers and opt-in bundled catalog providers. */
  const isConfigOwnedProvider = useCallback(
    (providerId: string) =>
      Boolean(
        config?.providers?.[providerId] &&
        (config.providers[providerId].extends ||
          getAcpProviderCatalog().some(
            (entry) => entry.id === providerId && entry.bundledProvider,
          )),
      ),
    [config],
  );

  const handleOpenProviderSettings = useCallback(
    (providerId: string) => {
      closeCatalog();
      // Amble Routing is a list of other provider connections, not agent software or an
      // account to connect. Its setup and detail actions belong to the Routing page.
      if (providerId === LYRE_ROUTING_PROVIDER_ID) {
        router.push(buildSettingsHostSectionRoute(serverId, "omniroute"));
        return;
      }
      openProviderSettings({
        serverId,
        provider: providerId,
        frame: sheetFrame,
      });
    },
    [closeCatalog, openProviderSettings, router, serverId, sheetFrame],
  );

  const handleOpenProviderSetup = useCallback(
    (providerId: string) => {
      closeCatalog();
      if (providerId === LYRE_ROUTING_PROVIDER_ID) {
        router.push(buildSettingsHostSectionRoute(serverId, "omniroute"));
        return;
      }
      setSetupProvider(providerId);
    },
    [closeCatalog, router, serverId],
  );

  const handleToggleEnabled = useCallback(
    async (providerId: string, enabled: boolean) => {
      // The row's switch is disabled while its own request is in flight; this also
      // guards against a duplicate save from any other caller.
      if (toggleInFlightRef.current.has(providerId)) return;
      toggleInFlightRef.current.add(providerId);
      setOptimisticEnabled((current) => ({
        ...current,
        [providerId]: enabled,
      }));
      setPendingProviderIds((current) => new Set(current).add(providerId));
      try {
        await patchConfig({ providers: { [providerId]: { enabled } } });
        if (enabled) setSetupProvider(providerId);
        // If the snapshot never reports the requested value, stop overriding it.
        const timer = setTimeout(() => {
          optimisticTimersRef.current.delete(timer);
          if (toggleInFlightRef.current.has(providerId)) return;
          setOptimisticEnabled((current) => {
            if (!(providerId in current)) return current;
            const next = { ...current };
            delete next[providerId];
            return next;
          });
        }, OPTIMISTIC_SETTLE_MS);
        optimisticTimersRef.current.add(timer);
      } catch (error) {
        setOptimisticEnabled((current) => {
          if (!(providerId in current)) return current;
          const next = { ...current };
          delete next[providerId];
          return next;
        });
        Alert.alert(
          t("settings.providers.updateErrorTitle"),
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        toggleInFlightRef.current.delete(providerId);
        setPendingProviderIds((current) => {
          if (!current.has(providerId)) return current;
          const next = new Set(current);
          next.delete(providerId);
          return next;
        });
      }
    },
    [patchConfig, t],
  );

  const handleRemoveProvider = useCallback(
    async (providerId: string, providerLabel: string) => {
      if (removingProviderIdRef.current) return;
      removingProviderIdRef.current = providerId;
      setRemovingProviderId(providerId);
      try {
        const confirmed = await confirmDialog({
          title: t("settings.providers.remove.confirmTitle", {
            name: providerLabel,
          }),
          message: t("settings.providers.remove.confirmMessage"),
          confirmLabel: t("settings.providers.remove.confirm"),
          destructive: true,
        });
        if (!confirmed) {
          return;
        }

        await patchConfig({ removeProviders: [providerId] });
      } catch (error) {
        Alert.alert(
          t("settings.providers.remove.errorTitle"),
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        if (removingProviderIdRef.current === providerId) {
          removingProviderIdRef.current = null;
        }
        setRemovingProviderId((current) => (current === providerId ? null : current));
      }
    },
    [patchConfig, t],
  );

  const handleInstall = useCallback(
    async (entry: AcpProviderCatalogItem) => {
      if (installRequestRef.current) return;
      const request = new AbortController();
      installRequestRef.current = request;
      setInstallingProviderId(entry.id);
      setInstallError(null);
      try {
        await addCatalogProvider({
          save: () =>
            patchConfig(
              buildAcpProviderConfigPatch(entry, (feature) =>
                selectHostFeature(useSessionStore.getState(), serverId, feature),
              ),
            ),
          refresh: () => refresh([entry.id]),
          signal: request.signal,
        });
        if (installRequestRef.current === request) setSetupProvider(entry.id);
      } catch (error) {
        if (installRequestRef.current === request && !request.signal.aborted) {
          const message = error instanceof Error ? error.message : String(error);
          setInstallError(message);
          toast.error(message);
        }
      } finally {
        if (installRequestRef.current === request) {
          installRequestRef.current = null;
          setInstallingProviderId(null);
        }
      }
    },
    [patchConfig, refresh, serverId, toast],
  );

  const closeSetup = useCallback(() => setSetupProvider(null), []);
  const openHostedAdd = hosted.openAdd;
  const addHosted = useCallback(
    (vendor: HostedCatalogEntry["vendor"]) => {
      closeCatalog();
      openHostedAdd(vendor);
    },
    [closeCatalog, openHostedAdd],
  );
  const catalogSheet = useCatalogSheetProps(sheetFrame, closeCatalog);
  const catalogAvailable = hasServer && isConnected;
  const browseTrailing = useMemo(
    () =>
      catalogAvailable ? (
        <Button
          variant="secondary"
          size="sm"
          onPress={openCatalog}
          accessibilityState={catalogOpenState}
          testID="browse-agent-catalog"
        >
          {t("settings.providers.addProvider")}
        </Button>
      ) : undefined,
    [catalogAvailable, catalogOpenState, openCatalog, t],
  );
  return (
    <>
      {setupProvider ? (
        <ProviderSetupSheet
          key={`${serverId}:${setupProvider}`}
          serverId={serverId}
          provider={setupProvider}
          onClose={closeSetup}
        />
      ) : null}
      <SettingsSection
        title={t("settings.aiAgents.agentSoftware.yourAgents")}
        info={t("settings.aiAgents.agentSoftware.yourAgentsHint")}
        testID="host-page-providers-card"
        style={styles.sectionSpacing}
        trailing={browseTrailing}
      >
        {!hasServer || !isConnected ? (
          <View style={[cardStyle, styles.emptyCard]}>
            <Text style={styles.emptyText}>{t("settings.providers.unavailable")}</Text>
          </View>
        ) : null}
        {hasServer && isConnected && isLoading ? <ProviderRowsSkeleton /> : null}
        {hasServer &&
        isConnected &&
        !isLoading &&
        providerDefinitions.length + hosted.providers.length > 0 ? (
          <View style={cardStyle}>
            {softwareGroups.map((group, index) => {
              const { def, entry } = group.entries[0]!;
              if (group.entries.length > 1) {
                return (
                  <LocalEndpointSoftwareGroup
                    key={group.id}
                    members={group.entries}
                    serverId={serverId}
                    first={index === 0}
                    pendingProviderIds={pendingProviderIds}
                    removingProviderId={removingProviderId}
                    supportsProviderRemoval={supportsProviderRemoval}
                    config={config}
                    onPress={handleOpenProviderSettings}
                    onSetup={handleOpenProviderSetup}
                    onToggleEnabled={handleToggleEnabled}
                    onRemove={handleRemoveProvider}
                  />
                );
              }
              return (
                <ProviderRow
                  key={def.id}
                  serverId={serverId}
                  def={def}
                  entry={entry}
                  enabled={entry.enabled ?? true}
                  isToggling={pendingProviderIds.has(def.id)}
                  isRemoving={removingProviderId === def.id}
                  canRemove={
                    supportsProviderRemoval &&
                    entry.source === "custom" &&
                    isConfigOwnedProvider(def.id)
                  }
                  isFirst={index === 0}
                  isCodexKey={isCodexDirectKey(entry, config)}
                  onPress={handleOpenProviderSettings}
                  onSetup={handleOpenProviderSetup}
                  onToggleEnabled={handleToggleEnabled}
                  onRemove={handleRemoveProvider}
                />
              );
            })}
            {hosted.providers.map((item, index) => (
              <HostedProviderRow
                key={item.id}
                item={item}
                connectorEnabled={hosted.connectorEnabled}
                isFirst={index === 0 && softwareGroups.length === 0}
                isToggling={hosted.pending}
                onPress={hosted.openProvider}
                onToggleEnabled={hosted.setEnabled}
              />
            ))}
          </View>
        ) : null}
        {hosted.error ? (
          <Text accessibilityRole="alert" style={styles.errorText}>
            {hosted.error}
          </Text>
        ) : null}
      </SettingsSection>
      {hosted.sheet}

      <View style={settingsStyles.card} testID="host-page-provider-links">
        {children}
        <LocalModelHelp serverId={serverId} bordered={Boolean(children)} />
      </View>

      {catalogOpen && catalogAvailable ? (
        <AdaptiveModalSheet
          webOverlay
          visible
          onClose={closeCatalog}
          {...catalogSheet}
          testID="host-page-add-provider-card"
        >
          {installError ? (
            <Text accessibilityRole="alert" style={styles.errorText} testID="provider-add-error">
              {installError}
            </Text>
          ) : null}
          <ProviderCatalogBoundary>
            {missingSoftware.length > 0 ? (
              <View style={settingsStyles.card} testID="missing-agent-software">
                {missingSoftware
                  .filter((entry) =>
                    `${entry.label ?? entry.provider} ${entry.provider}`
                      .toLowerCase()
                      .includes(catalogSearch.trim().toLowerCase()),
                  )
                  .map((entry, index) => (
                    <ProviderRow
                      key={entry.provider}
                      serverId={serverId}
                      def={buildProviderDefinitions([entry])[0]!}
                      entry={entry}
                      enabled={entry.enabled ?? true}
                      isToggling={pendingProviderIds.has(entry.provider)}
                      isRemoving={removingProviderId === entry.provider}
                      canRemove={
                        supportsProviderRemoval &&
                        entry.source === "custom" &&
                        isConfigOwnedProvider(entry.provider)
                      }
                      isFirst={index === 0}
                      isCodexKey={isCodexDirectKey(entry, config)}
                      onPress={handleOpenProviderSettings}
                      onSetup={handleOpenProviderSetup}
                      onToggleEnabled={handleToggleEnabled}
                      onRemove={handleRemoveProvider}
                    />
                  ))}
              </View>
            ) : null}
            <ProviderCatalogList
              serverId={serverId}
              installingProviderId={installingProviderId}
              onInstall={handleInstall}
              search={catalogSearch}
              onSearchChange={setCatalogSearch}
              onAddHosted={hosted.supported ? addHosted : undefined}
            />
          </ProviderCatalogBoundary>
        </AdaptiveModalSheet>
      ) : null}
    </>
  );
}

/** Back-compat composition; the AI & agents page renders the two destinations separately. */
export function ProvidersSection({ serverId }: ProvidersSectionProps) {
  return (
    <>
      <AgentSoftwareSection serverId={serverId} />
      <ProviderConnectionsSection serverId={serverId} />
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  sectionSpacing: {
    marginBottom: theme.spacing[4],
  },
  emptyCard: {
    padding: theme.spacing[4],
    alignItems: "center",
  },
  emptyText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  row: {
    gap: theme.spacing[3],
    minHeight: 56,
  },
  rowPressable: {
    flex: 1,
    minWidth: 0,
  },
  rowHovered: {
    backgroundColor: theme.colors.surface2,
  },
  skeletonIcon: {
    width: 20,
    height: 20,
    marginLeft: theme.spacing[6],
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface2,
  },
  skeletonTitle: {
    width: 160,
    height: 12,
    borderRadius: theme.borderRadius.sm,
    backgroundColor: theme.colors.surface2,
  },
  skeletonSwitch: {
    width: 36,
    height: 20,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface2,
  },
  rowPressed: {
    backgroundColor: theme.colors.surface3,
  },
  iconRail: {
    width: theme.iconSize.sm,
  },
  disabledLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  detailsToggle: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: theme.spacing[1],
    marginTop: theme.spacing[1],
  },
  detailsToggleText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  detailsChevronSlot: {
    width: theme.iconSize.sm,
    height: theme.iconSize.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  detailsChevronOpen: {
    transform: [{ rotate: "90deg" }],
  },
  rowContent: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  textColumn: {
    flex: 1,
    minWidth: 0,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  errorDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.statusDanger,
  },
  statusLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  separator: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  errorText: {
    color: theme.colors.palette.red[300],
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing[1],
  },
  trailingControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1],
  },
  menuButton: {
    width: 32,
    height: 32,
    borderRadius: theme.borderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  menuButtonHovered: {
    backgroundColor: theme.colors.surface2,
  },
  menuButtonPressed: {
    backgroundColor: theme.colors.surface3,
  },
}));
