import {
  useCallback,
  useEffect,
  useMemo,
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
import { Dimensions, Text, View, useWindowDimensions } from "react-native";
import { Monitor } from "lucide-react-native";
import { Button } from "@/components/ui/button";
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
      ? "Virtual screens need a one-time setup on this Windows computer."
      : "Open Amble on the Windows computer itself and choose Set up virtual screens there, then refresh.";
  if (capability.state === "ready") return null;
  switch (capability.reason) {
    case "permission-required":
      return "Finish virtual screen setup on this computer, then refresh.";
    case "engine-disconnected":
      return "The virtual screen service is reconnecting. Try refreshing its status.";
    case "capture-unavailable":
      return "This computer cannot capture a virtual screen right now.";
    case "platform-unsupported":
      return "Virtual Screens are not available on this computer's operating system yet.";
    case "adapter-unavailable":
      return "Virtual Screen setup is not available on this computer yet. Refresh after updating Amble.";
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
}: {
  capability: NonNullable<StreamDesktopAvailability["virtualDisplay"]>;
  busy: boolean;
  onCreate?(mode: StreamVirtualDisplaySelection): void;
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
    </>
  );
}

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
}) {
  const [confirmRemoveForId, setConfirmRemoveForId] = useState<string | null>(null);
  const status = virtualDisplayStatus(capability, hostPlatform, Boolean(setup));
  const activeScreenId = capability.activeScreenId;
  useEffect(() => setConfirmRemoveForId(null), [activeScreenId]);
  const armRemove = useCallback(
    () => setConfirmRemoveForId(activeScreenId ?? null),
    [activeScreenId],
  );
  const cancelRemove = useCallback(() => setConfirmRemoveForId(null), []);
  const confirmRemove = useCallback(() => {
    if (activeScreenId) onRemove?.(activeScreenId);
  }, [activeScreenId, onRemove]);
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
    <SettingsSection title="Virtual Screen" flush trailing={previewBadge}>
      <View style={settingsStyles.card}>
        <View style={styles.virtualChoice}>
          <Text style={styles.note}>
            Add a separate screen without changing your physical displays. It stays until removed or
            the creating owner connection closes.
          </Text>
          <Text style={styles.note}>
            Work in progress. Virtual Screens are still being validated on each operating system, so
            creating or viewing one may fail. Your physical displays are not affected.
          </Text>
          {status && <Text style={styles.note}>{status}</Text>}
          {setup && hostPlatform === "windows" && capability.state === "setup-required" && (
            <>
              <Text style={styles.note}>
                Windows will ask you to approve this once. Your displays do not change.
              </Text>
              <Button size="sm" disabled={setup.busy} onPress={setup.run}>
                {setup.busy ? "Waiting for Windows approval…" : "Set up virtual screens"}
              </Button>
              {setup.message && (
                <Text style={styles.feedback} accessibilityRole="alert">
                  {setup.message}
                </Text>
              )}
            </>
          )}
          {activeScreenId && (
            <Text style={styles.note}>A virtual screen is already active on this computer.</Text>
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
          <VirtualCreationControls capability={capability} busy={busy} onCreate={onCreate} />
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

interface ScreenChoiceProps {
  screen: StreamDesktopScreen;
  onChoose(source: DesktopSource): void;
  compact: boolean;
  primary?: boolean;
}

function ScreenChoice({ screen, onChoose, compact, primary = false }: ScreenChoiceProps) {
  const open = useCallback(
    () => onChoose({ kind: "screen", id: screen.id }),
    [onChoose, screen.id],
  );
  const choiceStyle = useMemo(
    () => [styles.screenChoice, compact && styles.screenChoiceCompact],
    [compact],
  );
  let actionLabel = "Open screen";
  let accessibleLabel = `Open desktop screen ${screen.label}`;
  if (screen.kind === "virtual") {
    actionLabel = "View virtual screen";
    accessibleLabel = `View virtual screen ${screen.label}`;
  } else if (primary) {
    actionLabel = "View Whole Desktop";
    accessibleLabel = actionLabel;
  }
  return (
    <View style={choiceStyle}>
      <View style={[styles.screenDescription, compact && styles.screenDescriptionCompact]}>
        <Text style={styles.sourceTitle}>{screen.label}</Text>
        <Text style={styles.note}>
          {screen.width} × {screen.height}
        </Text>
      </View>
      <Button
        accessibilityLabel={accessibleLabel}
        onPress={open}
        variant={primary ? "default" : "outline"}
        size="md"
        leftIcon={Monitor}
      >
        {actionLabel}
      </Button>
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

/** Opening the tab never starts capture; each listed source has an explicit open action. */
export function DesktopSourceChooser({
  availability,
  hostName,
  hostPlatform,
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
  const { width } = useWindowDimensions();
  const screens =
    availability?.available && availability.protocol === "native"
      ? (availability.screens ?? [])
      : [];
  const virtualDisplay = availability?.virtualDisplay;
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
      <View style={styles.startHeading}>
        <Text style={styles.sourceTitle}>Open a screen or app</Text>
        <Text style={styles.hostName}>{hostName}</Text>
      </View>
      <SettingsSection title="Computer Screens" flush>
        <View style={settingsStyles.card}>
          {status}
          <View style={styles.desktopChoices}>
            {hostPlatform === "macos" && screens.length > 0 && (
              <Text style={[styles.note, styles.audioNote]}>
                Supported Mac hosts include system audio when macOS permits it. Microphones are
                excluded.
              </Text>
            )}
            {screens.length === 1 && screens[0] && (
              <ScreenChoice screen={screens[0]} onChoose={onChoose} compact={width < 576} primary />
            )}
            {screens.length > 1 && (
              <View style={styles.sourceList} testID="desktop-screen-choices">
                {screens.map((screen) => (
                  <ScreenChoice
                    key={screen.id}
                    screen={screen}
                    onChoose={onChoose}
                    compact={width < 576}
                  />
                ))}
              </View>
            )}
            {screens.length === 0 &&
              (!status || (availability?.available && availability.protocol === "native")) && (
                <Text style={styles.note}>
                  {
                    "No desktop screen is ready. Check this computer's connection and desktop access."
                  }
                </Text>
              )}
            {gateway}
          </View>
        </View>
      </SettingsSection>
      {isVirtualDisplayVisible(virtualDisplay, hostPlatform) && (
        <VirtualScreenChoice
          capability={virtualDisplay}
          hostPlatform={hostPlatform}
          busy={virtualBusy}
          error={virtualError}
          onCreate={onCreateVirtual}
          onRemove={onRemoveVirtual}
          onChange={onChangeVirtual}
          setup={virtualSetup}
          activeScreen={screens.find(
            (screen) => screen.id === virtualDisplay.activeScreenId && screen.kind === "virtual",
          )}
        />
      )}
      <SettingsSection
        title="Quick Access apps"
        flush
        testID="desktop-quick-access-apps"
        trailing={editApps}
      >
        <View style={settingsStyles.card}>{apps}</View>
      </SettingsSection>
      <Text style={styles.note}>Your apps and agents keep running when you disconnect.</Text>
    </View>
  );
}
