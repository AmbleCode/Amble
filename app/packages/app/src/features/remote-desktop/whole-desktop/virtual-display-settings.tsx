import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Text, View } from "react-native";
import type {
  StreamDesktopAvailability,
  StreamDesktopScreen,
  StreamVirtualDisplayMode,
  StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";
import { Button } from "@/components/ui/button";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { useVirtualDisplay } from "./use-virtual-display";
import { supportsVirtualMode, type VirtualDisplayActionsClient } from "./virtual-display-actions";
import type { DesktopSource } from "./source-chooser";
import {
  displayOrientation,
  initialDisplayMode,
  sameDisplayMode,
  selectDisplayMode,
} from "./virtual-display-settings-model";
import { styles } from "./styles";
import { rememberDesktopStatus } from "./desktop-status-cache";
import { CustomResolutionFields, useScreenResolutionModel } from "./custom-resolution-fields";
import type { CustomResolutionModel } from "./custom-resolution-model";
const emptyModes: StreamVirtualDisplayMode[] = [];

function CustomDisplayControls({
  model,
  modes,
  busy,
  canApply,
  apply,
}: {
  model: CustomResolutionModel;
  modes: StreamVirtualDisplayMode[];
  busy: boolean;
  canApply: boolean;
  apply(): void;
}) {
  const state = useSyncExternalStore(model.subscribe, model.getState);
  const orientation = Number(state.height) > Number(state.width) ? "portrait" : "landscape";
  const choose = useCallback(
    (edit: { width: number; height: number }) => model.setDimensions(edit.width, edit.height),
    [model],
  );
  const orient = useCallback(
    (edit: { orientation: "landscape" | "portrait" }) => model.orient(edit.orientation),
    [model],
  );
  return (
    <>
      <Text style={styles.sourceTitle}>Resolution</Text>
      <CustomResolutionFields model={model} disabled={busy} />
      <View
        style={styles.virtualModes}
        accessibilityRole="radiogroup"
        accessibilityLabel="Virtual Screen resolution presets"
      >
        {modes
          .filter((mode) => mode.refreshHz === 60)
          .map((mode) => (
            <ResolutionChoice
              key={`${mode.width}x${mode.height}`}
              mode={mode}
              selected={Number(state.width) === mode.width && Number(state.height) === mode.height}
              busy={busy}
              onChoose={choose}
            />
          ))}
      </View>
      <Text style={styles.sourceTitle}>Orientation</Text>
      <View
        style={styles.virtualModes}
        accessibilityRole="radiogroup"
        accessibilityLabel="Virtual Screen orientation"
      >
        {(["landscape", "portrait"] as const).map((value) => (
          <OrientationChoice
            key={value}
            orientation={value}
            selected={orientation === value}
            busy={busy}
            onChoose={orient}
          />
        ))}
      </View>
      <Text style={styles.note}>
        Video quality and its frame rate ceiling stay in the viewer controls.
      </Text>
      <Text style={styles.note}>
        Applying settings recreates this screen and reconnects this view. Other viewers disconnect
        and windows may move to another display.
      </Text>
      <Button
        variant="outline"
        size="md"
        disabled={busy || !canApply}
        loading={busy}
        onPress={apply}
      >
        Apply display settings
      </Button>
    </>
  );
}

function DisplayChoice({
  label,
  selected,
  busy,
  onChoose,
}: {
  label: string;
  selected: boolean;
  busy: boolean;
  onChoose(): void;
}) {
  const state = useMemo(() => ({ selected }), [selected]);
  return (
    <Button
      size="sm"
      variant={selected ? "secondary" : "outline"}
      accessibilityRole="radio"
      accessibilityState={state}
      disabled={busy}
      onPress={onChoose}
    >
      {label}
    </Button>
  );
}

function ResolutionChoice({
  mode,
  selected,
  busy,
  onChoose,
}: {
  mode: StreamVirtualDisplayMode;
  selected: boolean;
  busy: boolean;
  onChoose(edit: { width: number; height: number }): void;
}) {
  const choose = useCallback(
    () => onChoose({ width: mode.width, height: mode.height }),
    [mode, onChoose],
  );
  return (
    <DisplayChoice
      label={`${mode.width} × ${mode.height}`}
      selected={selected}
      busy={busy}
      onChoose={choose}
    />
  );
}

function RefreshChoice({
  refreshHz,
  selected,
  busy,
  onChoose,
}: {
  refreshHz: number;
  selected: boolean;
  busy: boolean;
  onChoose(edit: { refreshHz: number }): void;
}) {
  const choose = useCallback(() => onChoose({ refreshHz }), [refreshHz, onChoose]);
  return (
    <DisplayChoice label={`${refreshHz} Hz`} selected={selected} busy={busy} onChoose={choose} />
  );
}

function OrientationChoice({
  orientation,
  selected,
  busy,
  onChoose,
}: {
  orientation: "landscape" | "portrait";
  selected: boolean;
  busy: boolean;
  onChoose(edit: { orientation: "landscape" | "portrait" }): void;
}) {
  const choose = useCallback(() => onChoose({ orientation }), [orientation, onChoose]);
  return (
    <DisplayChoice
      label={orientation === "landscape" ? "Landscape" : "Portrait"}
      selected={selected}
      busy={busy}
      onChoose={choose}
    />
  );
}

function DisplayModeControls({
  screen,
  capability,
  mode,
  busy,
  canApply,
  choose,
  apply,
}: {
  screen: StreamDesktopScreen;
  mode: StreamVirtualDisplayMode | null;
  busy: boolean;
  canApply: boolean;
  capability: StreamDesktopAvailability["virtualDisplay"];
  choose(edit: Parameters<typeof selectDisplayMode>[2]): void;
  apply(): void;
}) {
  const modes = capability?.modes ?? emptyModes;
  const orientation = mode ? displayOrientation(mode) : displayOrientation(screen);
  const resolutions = modes.filter(
    (entry, index) =>
      displayOrientation(entry) === orientation &&
      modes.findIndex(
        (candidate) => candidate.width === entry.width && candidate.height === entry.height,
      ) === index,
  );
  const rates = [
    ...new Set(
      modes
        .filter((entry) => entry.width === mode?.width && entry.height === mode?.height)
        .map((entry) => entry.refreshHz),
    ),
  ];
  const orientations = [...new Set(modes.map(displayOrientation))];
  const valid = mode && modes.some((entry) => sameDisplayMode(entry, mode));
  if (modes.length === 0)
    return (
      <Text style={styles.note}>
        {capability?.state === "ready" && capability.automaticMode === true
          ? "This computer chooses the virtual screen size automatically; fixed display settings are unavailable."
          : "Display settings are unavailable."}
      </Text>
    );
  return (
    <>
      <Text style={styles.sourceTitle}>Resolution</Text>
      <View
        style={styles.virtualModes}
        accessibilityRole="radiogroup"
        accessibilityLabel="Virtual Screen resolution"
      >
        {resolutions.map((entry) => (
          <ResolutionChoice
            key={`${entry.width}x${entry.height}`}
            mode={entry}
            selected={mode?.width === entry.width && mode?.height === entry.height}
            busy={busy}
            onChoose={choose}
          />
        ))}
      </View>
      <Text style={styles.sourceTitle}>Orientation</Text>
      <View
        style={styles.virtualModes}
        accessibilityRole="radiogroup"
        accessibilityLabel="Virtual Screen orientation"
      >
        {orientations.map((entry) => (
          <OrientationChoice
            key={entry}
            orientation={entry}
            selected={orientation === entry}
            busy={busy}
            onChoose={choose}
          />
        ))}
      </View>
      {orientations.length === 1 && (
        <Text style={styles.note}>
          This computer offers {orientations[0]} virtual screens only.
        </Text>
      )}
      <Text style={styles.sourceTitle}>Refresh rate</Text>
      <View
        style={styles.virtualModes}
        accessibilityRole="radiogroup"
        accessibilityLabel="Virtual Screen refresh rate"
      >
        {rates.map((entry) => (
          <RefreshChoice
            key={entry}
            refreshHz={entry}
            selected={mode?.refreshHz === entry}
            busy={busy}
            onChoose={choose}
          />
        ))}
      </View>
      {rates.length === 1 && (
        <Text style={styles.note}>
          This resolution supports {rates[0]} Hz. The viewer frame rate ceiling is a separate
          streaming setting.
        </Text>
      )}
      {mode && !valid && (
        <Text style={styles.note} accessibilityRole="alert">
          The selected settings are no longer available. Choose an available resolution.
        </Text>
      )}
      {capability?.state !== "ready" && (
        <Text style={styles.note}>
          Virtual Screen setup is not ready. Refresh its status before applying settings.
        </Text>
      )}
      <Text style={styles.note}>
        Applying settings recreates this screen and reconnects this view. Other viewers disconnect
        and windows may move to another display.
      </Text>
      <Button
        variant="outline"
        size="md"
        disabled={busy || !canApply}
        loading={busy}
        onPress={apply}
      >
        Apply display settings
      </Button>
    </>
  );
}

export function VirtualDisplaySettings({
  screen,
  capability,
  busy = false,
  onChange,
  draftMode,
  onDraftModeChange,
  customModel: providedModel,
}: {
  screen: StreamDesktopScreen;
  capability: StreamDesktopAvailability["virtualDisplay"];
  busy?: boolean;
  onChange?(screenId: string, mode: StreamVirtualDisplaySelection): void;
  draftMode?: StreamVirtualDisplayMode | null;
  onDraftModeChange?(mode: StreamVirtualDisplayMode | null): void;
  customModel?: CustomResolutionModel;
}) {
  const modes = capability?.modes ?? emptyModes;
  const customModel = useScreenResolutionModel(screen, capability, providedModel);
  const custom = useSyncExternalStore(customModel.subscribe, customModel.getState);
  const [localMode, setMode] = useState(() => initialDisplayMode(screen, modes));
  const presetMode = draftMode === undefined ? localMode : draftMode;
  const mode = custom.activated ? custom.mode : presetMode;
  const choose = useCallback(
    (edit: Parameters<typeof selectDisplayMode>[2]) => {
      const next = selectDisplayMode(modes, presetMode, edit);
      if (onDraftModeChange) onDraftModeChange(next);
      else setMode(next);
    },
    [modes, presetMode, onDraftModeChange],
  );
  const owned = capability?.activeScreenId === screen.id && capability.canRemove === true;
  const valid = mode !== null && supportsVirtualMode(capability, mode);
  const unchanged = mode && initialDisplayMode(screen, [mode]) !== null;
  const canApply = Boolean(
    owned && capability?.state === "ready" && valid && !unchanged && onChange,
  );
  const apply = useCallback(() => {
    const current = custom.activated ? customModel.getSubmission() : mode;
    if (canApply && current && initialDisplayMode(screen, [current]) === null)
      onChange?.(screen.id, current);
  }, [canApply, mode, onChange, screen, custom.activated, customModel]);
  const controls = custom.activated ? (
    <CustomDisplayControls
      model={customModel}
      modes={modes}
      busy={busy}
      canApply={canApply}
      apply={apply}
    />
  ) : (
    <DisplayModeControls
      screen={screen}
      mode={mode}
      capability={capability}
      busy={busy}
      canApply={canApply}
      choose={choose}
      apply={apply}
    />
  );
  return (
    <View style={styles.virtualChoice} testID="virtual-display-settings">
      <Text style={styles.note}>
        Current: {screen.width} × {screen.height}
        {screen.refreshHz === undefined ? "" : ` · ${Math.round(screen.refreshHz)} Hz`} ·{" "}
        {displayOrientation(screen) === "landscape" ? "Landscape" : "Portrait"}
      </Text>
      <Text style={styles.note}>
        Zoom, Fit, Full screen and video quality stay in the viewer controls.
      </Text>
      {owned ? (
        controls
      ) : (
        <Text style={styles.note}>
          Only the connection that created this screen can change its display settings.
        </Text>
      )}
    </View>
  );
}

/** One refresh per open; no hidden polling or native-display authority in this sheet. */
export function VirtualDisplaySettingsSheet({
  serverId,
  client,
  connected,
  screen,
  hostName,
  onClose,
  onOpen,
  onBack,
  visible = true,
}: {
  serverId: string;
  client: VirtualDisplayActionsClient;
  connected: boolean;
  screen: StreamDesktopScreen;
  hostName: string;
  onClose(): void;
  onOpen(source: DesktopSource): void;
  onBack(): void;
  visible?: boolean;
}) {
  const [availability, setAvailability] = useState<StreamDesktopAvailability | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshError, setRefreshError] = useState("");
  const [draftMode, setDraftMode] = useState<StreamVirtualDisplayMode | null | undefined>();
  const customModel = useScreenResolutionModel(screen, availability?.virtualDisplay);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const open = useCallback(
    (source: DesktopSource) => {
      onOpen(source);
      onClose();
    },
    [onClose, onOpen],
  );
  const virtual = useVirtualDisplay({
    serverId,
    client,
    connected,
    availability,
    onAvailabilityChange: setAvailability,
    onOpen: open,
    onRefresh: refresh,
  });
  useEffect(() => {
    if (!visible) return;
    let disposed = false;
    setLoading(true);
    setRefreshError("");
    if (!connected) {
      setAvailability(null);
      setLoading(false);
      setRefreshError("Connect to this computer, then refresh its display settings.");
      return;
    }
    void client
      .getDesktopStatus()
      .then((status) => {
        if (!disposed) {
          rememberDesktopStatus(client, status.availability);
          setAvailability(status.availability);
        }
        return undefined;
      })
      .catch(() => {
        if (!disposed)
          setRefreshError("Display settings could not be checked. Refresh to try again.");
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [client, connected, revision, visible]);
  const measured = availability?.screens?.find(
    (entry) => entry.id === screen.id && entry.kind === "virtual",
  );
  const close = useCallback(() => {
    if (!virtual.busy) onClose();
  }, [onClose, virtual.busy]);
  const sheetHeader = useMemo(
    () => ({
      title: "Virtual Screen display settings",
      subtitle: <Text style={styles.note}>{hostName}</Text>,
    }),
    [hostName],
  );
  return (
    <AdaptiveModalSheet visible={visible} onClose={close} header={sheetHeader}>
      <View style={styles.form}>
        {loading && <Text style={styles.note}>Checking display settings…</Text>}
        <>
          {measured ? (
            <VirtualDisplaySettings
              key={screen.id}
              screen={measured}
              capability={availability?.virtualDisplay}
              busy={virtual.busy || loading}
              onChange={refreshError ? undefined : virtual.change}
              draftMode={
                draftMode === undefined
                  ? initialDisplayMode(measured, availability?.virtualDisplay?.modes ?? emptyModes)
                  : draftMode
              }
              onDraftModeChange={setDraftMode}
              customModel={customModel}
            />
          ) : (
            !loading && (
              <Text style={styles.note}>
                This virtual screen is no longer available. Return to this computer to choose or
                create a screen.
              </Text>
            )
          )}
          {(refreshError || virtual.error) && (
            <Text style={styles.feedback} accessibilityRole="alert">
              {refreshError || virtual.error}
            </Text>
          )}
        </>
        <View style={styles.virtualActions}>
          <Button variant="ghost" size="md" disabled={virtual.busy || loading} onPress={refresh}>
            Refresh display settings
          </Button>
          <Button variant="ghost" size="md" disabled={virtual.busy} onPress={onBack}>
            Back to screens
          </Button>
        </View>
      </View>
    </AdaptiveModalSheet>
  );
}
