import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type {
  StreamDesktopAvailability,
  StreamDesktopScreen,
  StreamVirtualDisplayMode,
  StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";
import { Dimensions, Text, View, type ViewStyle } from "react-native";
import { Info, Layers, Monitor, Plus } from "lucide-react-native";
import { withUnistyles } from "react-native-unistyles";
import type { HostPlatform } from "@getpaseo/protocol/host-directory";
import { Button } from "@/components/ui/button";
import { PressHighlight } from "@/components/ui/press-highlight";
import { resolveHostPlatformIcon } from "@/components/icons/platform-mark-icons";
import type { Theme } from "@/styles/theme";
import { useTileGrid } from "@/features/remote-desktop/remote-app/tile-grid";
import { StatusBadge } from "@/components/ui/status-badge";
import { SettingsSection } from "@/components/settings/headings/settings-section";
import { settingsStyles } from "@/styles/settings";
import { styles } from "./styles";
import { VirtualDisplaySettings } from "./virtual-display-settings";
import { CustomResolutionFields, useCustomResolutionModel } from "./custom-resolution-fields";
import { defaultVirtualDisplaySelection } from "./device-resolution";
import { supportsVirtualMode } from "./virtual-display-actions";

export interface DesktopSource {
  kind: "screen";
  id: string;
}

export interface VirtualSetupControl {
  busy: boolean;
  message?: string;
  run(): void;
}

function virtualDisplayStatus(
  capability: NonNullable<StreamDesktopAvailability["virtualDisplay"]>,
  hostPlatform?: string | null,
  setupAvailable = false,
): string | null {
  if (hostPlatform === "windows" && capability.state === "setup-required")
    return setupAvailable
      ? "Set up once on this computer. Windows asks you to approve it, and your displays don't change."
      : "On the Windows computer, install Amble for all users and approve virtual display setup once, then refresh.";
  if (capability.state === "ready") return null;
  switch (capability.reason) {
    case "permission-required":
      return "Finish virtual screen setup on this computer, then refresh.";
    case "engine-disconnected":
      return "The virtual screen service is reconnecting. Try refreshing its status.";
    case "capture-unavailable":
      return "This computer cannot capture a virtual screen right now.";
    case "platform-unsupported":
      return "Virtual screens are not available on this computer's operating system yet.";
    case "adapter-unavailable":
      return "Virtual screen setup is not available on this computer yet. Refresh after updating Amble.";
    default:
      return "Creating a virtual screen is not available on this computer yet.";
  }
}

function VirtualModeButton({
  entry,
  selected,
  busy,
  onSelect,
}: {
  entry: StreamVirtualDisplayMode;
  selected: boolean;
  busy: boolean;
  onSelect(mode: StreamVirtualDisplayMode): void;
}) {
  const select = useCallback(() => onSelect(entry), [entry, onSelect]);
  const accessibilityState = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "outline"}
      accessibilityRole="radio"
      accessibilityState={accessibilityState}
      accessibilityLabel={`${entry.width} by ${entry.height} at ${entry.refreshHz} hertz`}
      disabled={busy}
      onPress={select}
    >
      {entry.width} × {entry.height} · {entry.refreshHz} Hz
    </Button>
  );
}

const automaticSelection = { kind: "automatic" } as const;

/** Preserve deliberate choices while the host still supports them. */
function resolveVirtualMode(
  capability: NonNullable<StreamDesktopAvailability["virtualDisplay"]>,
  selectedMode: StreamVirtualDisplaySelection | null,
  defaultMode: StreamVirtualDisplaySelection | undefined,
): StreamVirtualDisplaySelection | undefined {
  return selectedMode && supportsVirtualMode(capability, selectedMode) ? selectedMode : defaultMode;
}

const previewBadge = <StatusBadge label="Preview" variant="warning" />;

function VirtualResolutionPicker({
  capability,
  mode,
  busy,
  onSelect,
  onSelectAutomatic,
  customControl,
  deviceMode,
}: {
  capability: NonNullable<StreamDesktopAvailability["virtualDisplay"]>;
  mode: StreamVirtualDisplaySelection | undefined;
  busy: boolean;
  onSelect(mode: StreamVirtualDisplaySelection): void;
  onSelectAutomatic(): void;
  customControl?: ReactNode;
  deviceMode?: StreamVirtualDisplaySelection;
}) {
  const automaticSelected = Boolean(mode && "kind" in mode && mode.kind === "automatic");
  const automaticState = useMemo(() => ({ selected: automaticSelected }), [automaticSelected]);
  const deviceSelected = Boolean(mode && "kind" in mode && mode.kind === "custom");
  const deviceState = useMemo(() => ({ selected: deviceSelected }), [deviceSelected]);
  const selectDevice = useCallback(() => {
    if (deviceMode) onSelect(deviceMode);
  }, [deviceMode, onSelect]);
  return (
    <>
      <Text style={styles.sourceTitle}>Resolution</Text>
      <View style={styles.virtualModes} accessibilityRole="radiogroup">
        {deviceMode && "kind" in deviceMode && deviceMode.kind === "custom" && (
          <Button
            size="sm"
            variant={deviceSelected ? "secondary" : "outline"}
            accessibilityRole="radio"
            accessibilityState={deviceState}
            accessibilityLabel="Match this device's resolution"
            disabled={busy}
            onPress={selectDevice}
          >
            This device · {deviceMode.width} × {deviceMode.height}
          </Button>
        )}
        {capability.automaticMode === true && (
          <Button
            size="sm"
            variant={automaticSelected ? "secondary" : "outline"}
            accessibilityRole="radio"
            accessibilityState={automaticState}
            accessibilityLabel="Automatic virtual screen size"
            disabled={busy}
            onPress={onSelectAutomatic}
          >
            Automatic · chosen by this computer
          </Button>
        )}
        {capability.modes.map((entry) => {
          const selected = Boolean(
            mode &&
            !("kind" in mode) &&
            mode.width === entry.width &&
            mode.height === entry.height &&
            mode.refreshHz === entry.refreshHz,
          );
          return (
            <VirtualModeButton
              key={`${entry.width}x${entry.height}@${entry.refreshHz}`}
              entry={entry}
              selected={selected}
              busy={busy}
              onSelect={onSelect}
            />
          );
        })}
        {customControl}
      </View>
      {automaticSelected && (
        <Text style={styles.note}>The screen size will appear after this computer creates it.</Text>
      )}
    </>
  );
}

function VirtualRemoveControl({
  screenId,
  canRemove,
  confirming,
  busy,
  onArm,
  onCancel,
  onConfirm,
}: {
  screenId: string | undefined;
  canRemove: boolean;
  confirming: boolean;
  busy: boolean;
  onArm(): void;
  onCancel(): void;
  onConfirm(): void;
}) {
  if (!screenId) return null;
  if (!canRemove) {
    return (
      <Text style={styles.note}>Only the connection that created this screen can remove it.</Text>
    );
  }
  if (!confirming) {
    return (
      <Button size="sm" variant="outline" disabled={busy} onPress={onArm}>
        Remove virtual screen
      </Button>
    );
  }
  return (
    <View style={styles.virtualActions}>
      <Text style={styles.note}>Remove this virtual screen?</Text>
      <Button size="sm" variant="destructive" disabled={busy} onPress={onConfirm}>
        Remove screen
      </Button>
      <Button size="sm" variant="ghost" onPress={onCancel}>
        Cancel
      </Button>
    </View>
  );
}

function VirtualCreationControls({
  capability,
  busy,
  onCreate,
  onCancel,
}: {
  capability: NonNullable<StreamDesktopAvailability["virtualDisplay"]>;
  busy: boolean;
  onCreate?(mode: StreamVirtualDisplaySelection): void;
  /** Collapses the controls back to the "Add virtual screen" action. */
  onCancel?(): void;
}) {
  const [selectedMode, setSelectedMode] = useState<StreamVirtualDisplaySelection | null>(null);
  const [customSelected, setCustomSelected] = useState(false);
  const [requestingScreen] = useState(() => Dimensions.get("screen"));
  const defaultMode = defaultVirtualDisplaySelection(capability, requestingScreen);
  const seed =
    defaultMode && !("kind" in defaultMode && defaultMode.kind === "automatic")
      ? defaultMode
      : (capability.modes[0] ?? { width: 1920, height: 1080 });
  const customModel = useCustomResolutionModel(
    seed.width,
    seed.height,
    capability.customMode,
    undefined,
    capability.customRefreshRate,
  );
  const custom = useSyncExternalStore(customModel.subscribe, customModel.getState);
  const mode = customSelected
    ? custom.mode
    : resolveVirtualMode(capability, selectedMode, defaultMode);
  const selectCustom = useCallback(() => setCustomSelected(true), []);
  const selectPreset = useCallback((selection: StreamVirtualDisplaySelection) => {
    setCustomSelected(false);
    setSelectedMode(selection);
  }, []);
  const selectAutomatic = useCallback(() => {
    setCustomSelected(false);
    setSelectedMode(automaticSelection);
  }, []);
  const create = useCallback(() => {
    const current = customSelected ? customModel.getSubmission() : mode;
    if (current) onCreate?.(current);
  }, [mode, onCreate, customSelected, customModel]);
  const hasPresets = Boolean(defaultMode);
  const customControl = useMemo(
    () => (
      <Button
        size="sm"
        variant={customSelected ? "secondary" : "outline"}
        disabled={busy}
        onPress={selectCustom}
      >
        Custom resolution / refresh rate
      </Button>
    ),
    [customSelected, busy, selectCustom],
  );
  if (capability.state !== "ready" || capability.activeScreenId) return null;
  return (
    <>
      {hasPresets && (
        <VirtualResolutionPicker
          capability={capability}
          mode={customSelected ? undefined : (mode ?? undefined)}
          busy={busy}
          onSelect={selectPreset}
          onSelectAutomatic={selectAutomatic}
          customControl={customControl}
          deviceMode={defaultMode}
        />
      )}
      {!hasPresets && customControl}
      {customSelected && <CustomResolutionFields model={customModel} disabled={busy} />}
      <View style={styles.virtualActions}>
        {(mode || customSelected) && (
          <Button
            size="md"
            variant="outline"
            disabled={busy || !onCreate || !mode}
            loading={busy}
            onPress={create}
          >
            Create and view virtual screen
          </Button>
        )}
        {onCancel ? (
          <Button variant="ghost" disabled={busy} onPress={onCancel}>
            Cancel
          </Button>
        ) : null}
      </View>
    </>
  );
}

const VIRTUAL_SCREEN_SUMMARY =
  "Work in progress, so it may fail on some systems. Your physical displays don't change.";
const VIRTUAL_SCREEN_DETAILS =
  "A virtual screen adds a separate screen without changing your physical displays. It stays until you remove it or the connection that created it closes. Virtual screens are still being validated on each operating system, so creating or viewing one may fail.";

const ThemedLayers = withUnistyles(Layers);
const ThemedInfo = withUnistyles(Info);
const ThemedMonitor = withUnistyles(Monitor);
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundIcon = (theme: Theme) => ({ color: theme.colors.foreground });

function VirtualScreenChoice({
  capability,
  hostPlatform,
  busy,
  error,
  onCreate,
  onRemove,
  onChange,
  activeScreen,
  setup,
  startOpen,
}: {
  capability: NonNullable<StreamDesktopAvailability["virtualDisplay"]>;
  setup?: VirtualSetupControl;
  hostPlatform?: string | null;
  busy: boolean;
  error?: string;
  onCreate?(mode: StreamVirtualDisplaySelection): void;
  onRemove?(screenId: string): void;
  onChange?(screenId: string, mode: StreamVirtualDisplaySelection): void;
  activeScreen?: StreamDesktopScreen;
  /** Show the creation controls without the extra press, when no other screen can be viewed. */
  startOpen: boolean;
}) {
  const [confirmRemoveForId, setConfirmRemoveForId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const status = virtualDisplayStatus(capability, hostPlatform, Boolean(setup));
  const activeScreenId = capability.activeScreenId;
  useEffect(() => {
    setConfirmRemoveForId(null);
    setAdding(false);
  }, [activeScreenId]);
  const armRemove = useCallback(
    () => setConfirmRemoveForId(activeScreenId ?? null),
    [activeScreenId],
  );
  const cancelRemove = useCallback(() => setConfirmRemoveForId(null), []);
  const confirmRemove = useCallback(() => {
    if (activeScreenId) onRemove?.(activeScreenId);
  }, [activeScreenId, onRemove]);
  const startAdding = useCallback(() => setAdding(true), []);
  const stopAdding = useCallback(() => setAdding(false), []);
  const toggleDetails = useCallback(() => setDetailsOpen((open) => !open), []);
  const detailsState = useMemo(() => ({ expanded: detailsOpen }), [detailsOpen]);
  const canAdd = capability.state === "ready" && !activeScreenId;
  const creating = canAdd && (adding || startOpen);
  const removeControl: ReactNode = (
    <VirtualRemoveControl
      screenId={activeScreenId}
      canRemove={capability.canRemove === true}
      confirming={confirmRemoveForId === activeScreenId}
      busy={busy || !onRemove}
      onArm={armRemove}
      onCancel={cancelRemove}
      onConfirm={confirmRemove}
    />
  );
  return (
    <SettingsSection
      title="Virtual screen"
      flush
      trailing={previewBadge}
      testID="desktop-virtual-screen"
    >
      <View style={settingsStyles.card}>
        <View style={styles.virtualChoice}>
          <View style={styles.virtualSummary}>
            <View style={styles.glyphTile}>
              <ThemedLayers size={18} uniProps={mutedIcon} />
            </View>
            <View style={styles.virtualSummaryCopy}>
              <Text style={styles.cardTitle}>
                {activeScreenId
                  ? "A virtual screen is already active on this computer."
                  : "Add a screen for remote work"}
              </Text>
              <Text style={styles.note}>{VIRTUAL_SCREEN_SUMMARY}</Text>
              <View style={styles.disclosureRow}>
                <Button
                  size="sm"
                  variant="ghost"
                  accessibilityState={detailsState}
                  onPress={toggleDetails}
                  style={styles.disclosureButton}
                >
                  {detailsOpen ? "Show less" : "Learn more"}
                </Button>
              </View>
              {detailsOpen ? <Text style={styles.note}>{VIRTUAL_SCREEN_DETAILS}</Text> : null}
            </View>
            {canAdd && !creating ? (
              <Button leftIcon={Plus} onPress={startAdding} testID="add-virtual-screen">
                Add virtual screen
              </Button>
            ) : null}
          </View>
          {status && <Text style={styles.note}>{status}</Text>}
          {setup && hostPlatform === "windows" && capability.state === "setup-required" && (
            <>
              <View style={styles.virtualActions}>
                <Button disabled={setup.busy} onPress={setup.run}>
                  {setup.busy ? "Waiting for Windows approval…" : "Set up virtual screens"}
                </Button>
              </View>
              {setup.message && (
                <Text style={styles.feedback} accessibilityRole="alert">
                  {setup.message}
                </Text>
              )}
            </>
          )}
          {activeScreen && (
            <VirtualDisplaySettings
              key={activeScreen.id}
              screen={activeScreen}
              capability={capability}
              busy={busy}
              onChange={onChange}
            />
          )}
          {removeControl}
          {creating ? (
            <VirtualCreationControls
              capability={capability}
              busy={busy}
              onCreate={onCreate}
              onCancel={startOpen ? undefined : stopAdding}
            />
          ) : null}
          {error && (
            <Text style={styles.feedback} accessibilityRole="alert">
              {error}
            </Text>
          )}
        </View>
      </View>
    </SettingsSection>
  );
}

const SCREEN_CARD_MIN = 200;
const SCREEN_CARD_GAP = 12;
const SCREEN_CARD_MAX_COLUMNS = 3;

function formatRefresh(refreshHz: number | undefined): string | null {
  if (!refreshHz) return null;
  return `${Math.round(refreshHz)} Hz`;
}

/**
 * A drawn stand-in for the screen: the host shares no picture before capture starts, so the
 * frame keeps the screen's own shape and names its resolution instead.
 */
function ScreenThumbnail({ screen }: { screen: StreamDesktopScreen }) {
  const ratio = Math.min(3.2, Math.max(0.5, screen.width / screen.height));
  const displayStyle = useMemo(
    () => [
      styles.thumbnailDisplay,
      ratio >= 16 / 10
        ? { width: "84%" as const, aspectRatio: ratio }
        : { height: "78%" as const, aspectRatio: ratio },
    ],
    [ratio],
  );
  return (
    <View style={styles.thumbnailDisplayFrame}>
      <View style={displayStyle}>
        <ThemedMonitor size={20} uniProps={mutedIcon} />
        <Text style={styles.thumbnailResolution} numberOfLines={1}>
          {screen.width} × {screen.height}
        </Text>
      </View>
    </View>
  );
}

interface ScreenChoiceProps {
  screen: StreamDesktopScreen;
  /** One-based position among the host's screens, for the "Display N" line. */
  position: number;
  onChoose(source: DesktopSource): void;
  /** Sizing from the grid, so each card takes its share of the row. */
  itemStyle: ViewStyle;
  primary?: boolean;
}

function screenKindLabel(screen: StreamDesktopScreen, position: number, primary: boolean): string {
  if (screen.kind === "virtual") return "Virtual screen";
  if (primary) return "Whole desktop";
  return `Display ${position}`;
}

function ScreenChoice({
  screen,
  position,
  onChoose,
  itemStyle,
  primary = false,
}: ScreenChoiceProps) {
  const [hovered, setHovered] = useState(false);
  const hoverIn = useCallback(() => setHovered(true), []);
  const hoverOut = useCallback(() => setHovered(false), []);
  const open = useCallback(
    () => onChoose({ kind: "screen", id: screen.id }),
    [onChoose, screen.id],
  );
  const cardStyle = useMemo(
    () => [styles.screenCard, itemStyle, hovered && styles.screenCardHovered],
    [hovered, itemStyle],
  );
  const virtual = screen.kind === "virtual";
  let accessibleLabel = `View desktop screen ${screen.label}`;
  if (virtual) accessibleLabel = `View virtual screen ${screen.label}`;
  else if (primary) accessibleLabel = "View whole desktop";
  const kind = screenKindLabel(screen, position, primary);
  const detail = [
    kind.toLowerCase() === screen.label.toLowerCase() ? null : kind,
    formatRefresh(screen.refreshHz),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <View style={cardStyle} testID={`desktop-screen-card-${screen.id}`}>
      {/* The preview is a larger pointer target for the same action as View; assistive
          technology and the keyboard reach that action once, through the View button. */}
      <PressHighlight
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        aria-hidden
        focusable={false}
        onPress={open}
        onHoverIn={hoverIn}
        onHoverOut={hoverOut}
        style={styles.thumbnail}
        highlightStyle={styles.thumbnailPressed}
        testID={`desktop-screen-preview-${screen.id}`}
      >
        <ScreenThumbnail screen={screen} />
      </PressHighlight>
      <View style={styles.screenCardFooter}>
        <View style={styles.screenDescription}>
          <View style={styles.screenTitleRow}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {screen.label}
            </Text>
          </View>
          <Text style={styles.note} numberOfLines={1}>
            {detail || `${screen.width} × ${screen.height}`}
          </Text>
        </View>
        <Button
          accessibilityLabel={accessibleLabel}
          onPress={open}
          variant={primary ? "default" : "secondary"}
        >
          View
        </Button>
      </View>
    </View>
  );
}

function isVirtualDisplayVisible(
  capability: StreamDesktopAvailability["virtualDisplay"],
  hostPlatform: string | null | undefined,
): capability is NonNullable<StreamDesktopAvailability["virtualDisplay"]> {
  return Boolean(
    capability &&
    (hostPlatform === "macos" ||
      (hostPlatform === "windows" && capability.state === "setup-required") ||
      capability.state === "ready" ||
      Boolean(capability.activeScreenId)),
  );
}

function ComputerStatusDot({ connected }: { connected: boolean }) {
  return <View style={[styles.statusDot, connected ? styles.statusDotOn : styles.statusDotOff]} />;
}

const connectedStatusDot = <ComputerStatusDot connected />;
const disconnectedStatusDot = <ComputerStatusDot connected={false} />;

/** The computer this page opens: its mark, its name, whether it is reachable, and the page's job. */
function ComputerHeader({
  hostName,
  hostPlatform,
  connected,
}: {
  hostName: string;
  hostPlatform?: string | null;
  connected?: boolean;
}) {
  const platform = isHostPlatform(hostPlatform) ? hostPlatform : null;
  const PlatformIcon = resolveHostPlatformIcon(platform, ThemedMonitor);
  return (
    <View style={styles.computerHeader} testID="desktop-chooser-header">
      <View style={styles.computerMark}>
        <PlatformIcon size={22} uniProps={foregroundIcon} />
      </View>
      <View style={styles.computerCopy}>
        <Text style={styles.hostName} numberOfLines={1} testID="desktop-chooser-host-name">
          {hostName}
        </Text>
        <Text style={styles.note}>Open a screen or app</Text>
      </View>
      {connected === undefined ? null : (
        <View accessible accessibilityLabel={connected ? "Connected" : "Not connected"}>
          <StatusBadge
            label={connected ? "Connected" : "Not connected"}
            variant={connected ? "success" : "muted"}
            leading={connected ? connectedStatusDot : disconnectedStatusDot}
          />
        </View>
      )}
    </View>
  );
}

function isHostPlatform(value: string | null | undefined): value is HostPlatform {
  return value === "macos" || value === "windows" || value === "linux";
}

function nativeScreens(availability: StreamDesktopAvailability | null): StreamDesktopScreen[] {
  return availability?.available && availability.protocol === "native"
    ? (availability.screens ?? [])
    : [];
}

/**
 * A status refresh clears availability until the host answers. The virtual screen card stays
 * mounted (hidden) through that gap on the last answer, so a chosen resolution, a custom draft or
 * unapplied display settings survive the refresh; a real answer replaces or removes it.
 */
function useVirtualCardSource(
  availability: StreamDesktopAvailability | null,
  hostPlatform: string | null | undefined,
): StreamDesktopAvailability | null {
  const retained = useRef<StreamDesktopAvailability | null>(null);
  if (availability) {
    retained.current = isVirtualDisplayVisible(availability.virtualDisplay, hostPlatform)
      ? availability
      : null;
  }
  return availability ?? retained.current;
}

const NO_SCREEN_MESSAGE =
  "No desktop screen is ready. Check this computer's connection and desktop access.";

function ScreensSection({
  availability,
  hostPlatform,
  onChoose,
  status,
  gateway,
}: {
  availability: StreamDesktopAvailability | null;
  hostPlatform?: string | null;
  onChoose(source: DesktopSource): void;
  status?: ReactNode;
  gateway?: ReactNode;
}) {
  const grid = useTileGrid({
    minTile: SCREEN_CARD_MIN,
    gap: SCREEN_CARD_GAP,
    maxColumns: SCREEN_CARD_MAX_COLUMNS,
  });
  const screens = nativeScreens(availability);
  const empty = screens.length === 0;
  const native = Boolean(availability?.available && availability.protocol === "native");
  const showNoScreen = empty && (!status || native);
  return (
    <SettingsSection title="Screens" flush testID="desktop-screens">
      <View style={styles.screensBody}>
        {/* One stable slot for the status: it owns the host status request, so moving it
            between the empty card and the grid would remount it and restart the check. */}
        <View style={empty ? [settingsStyles.card, styles.screensEmpty] : styles.hidden}>
          {status}
          {showNoScreen && (
            <View style={styles.screensEmptyRow}>
              <View style={styles.glyphTile}>
                <ThemedMonitor size={18} uniProps={mutedIcon} />
              </View>
              <Text style={[styles.note, styles.screensEmptyText]}>{NO_SCREEN_MESSAGE}</Text>
            </View>
          )}
          {empty ? gateway : null}
        </View>
        {empty ? null : (
          <View
            style={styles.screenGrid}
            onLayout={grid.onLayout}
            testID={screens.length > 1 ? "desktop-screen-choices" : undefined}
          >
            {screens.map((screen, index) => (
              <ScreenChoice
                key={screen.id}
                screen={screen}
                position={index + 1}
                onChoose={onChoose}
                itemStyle={grid.itemStyle}
                primary={screens.length === 1}
              />
            ))}
          </View>
        )}
        {empty ? null : gateway}
        {hostPlatform === "macos" && !empty && (
          <View style={styles.centeredNote}>
            <Text style={[styles.note, styles.audioNote]}>
              Supported Mac hosts include system audio when macOS permits it. Microphones are
              excluded.
            </Text>
          </View>
        )}
      </View>
    </SettingsSection>
  );
}

/** Opening the tab never starts capture; each listed source has an explicit open action. */
export function DesktopSourceChooser({
  availability,
  hostName,
  hostPlatform,
  connected,
  onChoose,
  apps,
  onEditApps,
  status,
  gateway,
  virtualBusy = false,
  virtualError,
  onCreateVirtual,
  onRemoveVirtual,
  onChangeVirtual,
  virtualSetup,
}: {
  virtualSetup?: VirtualSetupControl;
  availability: StreamDesktopAvailability | null;
  hostName: string;
  hostPlatform?: string | null;
  /** Shown beside the computer's name; omitted callers show no connection badge. */
  connected?: boolean;
  onChoose(source: DesktopSource): void;
  apps: ReactNode;
  onEditApps(): void;
  status?: ReactNode;
  gateway?: ReactNode;
  virtualBusy?: boolean;
  virtualError?: string;
  onCreateVirtual?(mode: StreamVirtualDisplaySelection): void;
  onRemoveVirtual?(screenId: string): void;
  onChangeVirtual?(screenId: string, mode: StreamVirtualDisplaySelection): void;
}) {
  const virtualSource = useVirtualCardSource(availability, hostPlatform);
  const virtualCapability = virtualSource?.virtualDisplay;
  const virtualScreens = nativeScreens(virtualSource);
  const editApps = useMemo(
    () => (
      <Button size="sm" variant="ghost" onPress={onEditApps}>
        Edit apps
      </Button>
    ),
    [onEditApps],
  );
  return (
    <View style={styles.start} testID="desktop-source-chooser">
      <ComputerHeader hostName={hostName} hostPlatform={hostPlatform} connected={connected} />
      <ScreensSection
        availability={availability}
        hostPlatform={hostPlatform}
        onChoose={onChoose}
        status={status}
        gateway={gateway}
      />
      {isVirtualDisplayVisible(virtualCapability, hostPlatform) && (
        <View style={availability ? styles.virtualSlot : styles.hidden}>
          <VirtualScreenChoice
            capability={virtualCapability}
            hostPlatform={hostPlatform}
            busy={virtualBusy}
            error={virtualError}
            onCreate={onCreateVirtual}
            onRemove={onRemoveVirtual}
            onChange={onChangeVirtual}
            setup={virtualSetup}
            startOpen={virtualScreens.length === 0}
            activeScreen={virtualScreens.find(
              (screen) =>
                screen.id === virtualCapability.activeScreenId && screen.kind === "virtual",
            )}
          />
        </View>
      )}
      <SettingsSection
        title="Quick Access apps"
        flush
        testID="desktop-quick-access-apps"
        trailing={editApps}
      >
        {apps}
      </SettingsSection>
      <View style={styles.footerNote}>
        <ThemedInfo size={14} uniProps={mutedIcon} />
        <Text style={[styles.note, styles.footerNoteText]}>
          Your apps and agents keep running when you disconnect.
        </Text>
      </View>
    </View>
  );
}
