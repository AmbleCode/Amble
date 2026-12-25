import { useCallback, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Check from "lucide-react-native/icons/check";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import SlidersHorizontal from "lucide-react-native/icons/sliders-horizontal";
import Sparkles from "lucide-react-native/icons/sparkles";
import type {
  StreamDesktopAvailability,
  StreamVirtualDisplayMode,
  StreamVirtualDisplaySelection,
} from "@getpaseo/protocol/whole-desktop";
import { PressHighlight } from "@/components/ui/press-highlight";
import { StatusBadge } from "@/components/ui/status-badge";
import { isWeb } from "@/constants/platform";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import { aspectRatioLabel } from "./custom-resolution-model";

type Capability = NonNullable<StreamDesktopAvailability["virtualDisplay"]>;

const ThemedCheck = withUnistyles(Check);
const ThemedChevronDown = withUnistyles(ChevronDown);
const ThemedChevronUp = withUnistyles(ChevronUp);
const ThemedSliders = withUnistyles(SlidersHorizontal);
const ThemedSparkles = withUnistyles(Sparkles);
const accentForegroundIcon = (theme: Theme) => ({ color: theme.colors.accentForeground });
const mutedIcon = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const foregroundIcon = (theme: Theme) => ({ color: theme.colors.foreground });

const recommendedBadge = <StatusBadge label="Recommended" variant="success" />;

/** The drawn display: sized to the screen's own shape inside a fixed frame, so shapes compare. */
const FRAME_WIDTH = 52;
const FRAME_HEIGHT = 36;

export function screenShapeSize(width: number, height: number): { width: number; height: number } {
  const ratio = Math.min(3.6, Math.max(0.4, width / height));
  return ratio >= FRAME_WIDTH / FRAME_HEIGHT
    ? { width: FRAME_WIDTH, height: Math.round(FRAME_WIDTH / ratio) }
    : { width: Math.round(FRAME_HEIGHT * ratio), height: FRAME_HEIGHT };
}

function ScreenShape({
  width,
  height,
  selected,
  automatic = false,
}: {
  width?: number;
  height?: number;
  selected: boolean;
  automatic?: boolean;
}) {
  const size = useMemo(
    () => (width && height ? screenShapeSize(width, height) : screenShapeSize(16, 9)),
    [width, height],
  );
  const displayStyle = useMemo(
    () => [
      styles.shape,
      size,
      selected ? styles.shapeSelected : styles.shapeIdle,
      automatic && styles.shapeAutomatic,
    ],
    [size, selected, automatic],
  );
  return (
    <View style={styles.shapeFrame}>
      <View style={displayStyle}>
        {automatic ? <ThemedSparkles size={ICON_SIZE.sm} uniProps={mutedIcon} /> : null}
      </View>
    </View>
  );
}

interface ResolutionChoice {
  key: string;
  title: string;
  detail: string;
  accessibilityLabel: string;
  width?: number;
  height?: number;
  automatic?: boolean;
  selected: boolean;
  recommended: boolean;
  wide: boolean;
  select(): void;
}

function ResolutionCard({
  choice,
  busy,
  tabStop,
}: {
  choice: ResolutionChoice;
  busy: boolean;
  tabStop: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const onFocus = useCallback(() => setFocused(true), []);
  const onBlur = useCallback(() => setFocused(false), []);
  const state = useMemo(
    () => ({ selected: choice.selected, disabled: busy }),
    [choice.selected, busy],
  );
  const cardStyle = useMemo(
    () => [
      styles.card,
      choice.wide ? styles.cardWide : styles.cardTile,
      choice.selected && styles.cardSelected,
      focused && styles.cardFocused,
      busy && styles.cardDisabled,
    ],
    [choice.selected, choice.wide, focused, busy],
  );
  const webProps = isWeb
    ? {
        tabIndex: tabStop ? (0 as const) : (-1 as const),
        "aria-checked": choice.selected,
        // react-native-web ignores accessibilityState, so the web needs these spelled out.
        "aria-selected": choice.selected,
      }
    : {};
  return (
    <PressHighlight
      accessibilityRole="radio"
      accessibilityState={state}
      accessibilityLabel={choice.accessibilityLabel}
      disabled={busy}
      onPress={choice.select}
      onFocus={onFocus}
      onBlur={onBlur}
      style={cardStyle}
      highlightStyle={choice.selected ? undefined : styles.cardPressed}
      testID={`virtual-resolution-${choice.key}`}
      {...webProps}
    >
      <View style={choice.wide ? styles.cardRow : styles.cardColumn}>
        <ScreenShape
          width={choice.width}
          height={choice.height}
          selected={choice.selected}
          automatic={choice.automatic}
        />
        <View style={[styles.cardCopy, !choice.wide && styles.cardCopyTile]}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {choice.title}
          </Text>
          <Text style={styles.cardDetail} numberOfLines={2}>
            {choice.detail}
          </Text>
        </View>
        {choice.recommended ? <View style={styles.cardBadge}>{recommendedBadge}</View> : null}
      </View>
      <View style={choice.selected ? styles.tickOn : styles.tickOff}>
        {choice.selected ? (
          <ThemedCheck size={ICON_SIZE.xs} uniProps={accentForegroundIcon} />
        ) : null}
      </View>
    </PressHighlight>
  );
}

function formatDetail(entry: StreamVirtualDisplayMode): string {
  const shape = aspectRatioLabel(entry.width, entry.height);
  return [shape, `${entry.refreshHz} Hz`].filter(Boolean).join(" · ");
}

function isSelection(
  mode: StreamVirtualDisplaySelection | undefined,
  entry: StreamVirtualDisplayMode,
): boolean {
  return Boolean(
    mode &&
    !("kind" in mode) &&
    mode.width === entry.width &&
    mode.height === entry.height &&
    mode.refreshHz === entry.refreshHz,
  );
}

function buildChoices({
  capability,
  mode,
  deviceMode,
  onSelect,
  onSelectAutomatic,
}: {
  capability: Capability;
  mode: StreamVirtualDisplaySelection | undefined;
  deviceMode: StreamVirtualDisplaySelection | undefined;
  onSelect(mode: StreamVirtualDisplaySelection): void;
  onSelectAutomatic(): void;
}): { featured: ResolutionChoice[]; common: ResolutionChoice[] } {
  const featured: ResolutionChoice[] = [];
  const recommendedAutomatic = Boolean(
    deviceMode && "kind" in deviceMode && deviceMode.kind === "automatic",
  );
  if (deviceMode && "kind" in deviceMode && deviceMode.kind === "custom") {
    const shape = aspectRatioLabel(deviceMode.width, deviceMode.height);
    featured.push({
      key: "device",
      title: `This device · ${deviceMode.width} × ${deviceMode.height}`,
      detail: [shape, "Matches the screen you are using"].filter(Boolean).join(" · "),
      accessibilityLabel: "Match this device's resolution",
      width: deviceMode.width,
      height: deviceMode.height,
      selected: Boolean(mode && "kind" in mode && mode.kind === "custom"),
      recommended: true,
      wide: true,
      select: () => onSelect(deviceMode),
    });
  }
  if (capability.automaticMode === true) {
    featured.push({
      key: "automatic",
      title: "Automatic",
      detail: "Chosen by this computer",
      accessibilityLabel: "Automatic virtual screen size",
      automatic: true,
      selected: Boolean(mode && "kind" in mode && mode.kind === "automatic"),
      recommended: recommendedAutomatic,
      wide: true,
      select: onSelectAutomatic,
    });
  }
  const common = capability.modes.map<ResolutionChoice>((entry) => ({
    key: `${entry.width}x${entry.height}@${entry.refreshHz}`,
    title: `${entry.width} × ${entry.height}`,
    detail: formatDetail(entry),
    accessibilityLabel: `${entry.width} by ${entry.height} at ${entry.refreshHz} hertz`,
    width: entry.width,
    height: entry.height,
    selected: isSelection(mode, entry),
    recommended: isSelection(deviceMode, entry),
    wide: false,
    select: () => onSelect(entry),
  }));
  return { featured, common };
}

function useRovingKeys(choices: ResolutionChoice[], busy: boolean) {
  return useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (busy || choices.length === 0) return;
      const step =
        event.key === "ArrowRight" || event.key === "ArrowDown"
          ? 1
          : event.key === "ArrowLeft" || event.key === "ArrowUp"
            ? -1
            : 0;
      const edge = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1 : null;
      if (!step && edge === null) return;
      const nodes = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
      const here = nodes.indexOf((event.target as HTMLElement).closest('[role="radio"]')!);
      const next = edge ?? (here < 0 ? 0 : (here + step + choices.length) % choices.length);
      event.preventDefault();
      choices[next]?.select();
      nodes[next]?.focus();
    },
    [busy, choices],
  );
}

export function VirtualResolutionPicker({
  capability,
  mode,
  busy,
  onSelect,
  onSelectAutomatic,
  deviceMode,
}: {
  capability: Capability;
  mode: StreamVirtualDisplaySelection | undefined;
  busy: boolean;
  onSelect(mode: StreamVirtualDisplaySelection): void;
  onSelectAutomatic(): void;
  deviceMode?: StreamVirtualDisplaySelection;
}) {
  const { featured, common } = useMemo(
    () => buildChoices({ capability, mode, deviceMode, onSelect, onSelectAutomatic }),
    [capability, mode, deviceMode, onSelect, onSelectAutomatic],
  );
  const all = useMemo(() => [...featured, ...common], [featured, common]);
  const onKeyDown = useRovingKeys(all, busy);
  const selectedKey = all.find((choice) => choice.selected)?.key ?? all[0]?.key;
  const groupProps = isWeb ? { onKeyDown } : {};
  const automaticSelected = Boolean(mode && "kind" in mode && mode.kind === "automatic");
  return (
    <View
      style={styles.picker}
      accessibilityRole="radiogroup"
      accessibilityLabel="Virtual screen resolution"
      {...groupProps}
    >
      {featured.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.groupLabel}>Quick pick</Text>
          <View style={styles.stack}>
            {featured.map((choice) => (
              <ResolutionCard
                key={choice.key}
                choice={choice}
                busy={busy}
                tabStop={choice.key === selectedKey}
              />
            ))}
          </View>
        </View>
      ) : null}
      {common.length > 0 ? (
        <View style={styles.group}>
          <Text style={styles.groupLabel}>Common sizes</Text>
          <View style={styles.grid}>
            {common.map((choice) => (
              <ResolutionCard
                key={choice.key}
                choice={choice}
                busy={busy}
                tabStop={choice.key === selectedKey}
              />
            ))}
          </View>
        </View>
      ) : null}
      {automaticSelected ? (
        <Text style={styles.note}>The screen size will appear after this computer creates it.</Text>
      ) : null}
    </View>
  );
}

/** Custom width, height and refresh rate, folded away until asked for. */
export function CustomResolutionDisclosure({
  open,
  busy,
  onToggle,
  children,
}: {
  open: boolean;
  busy: boolean;
  onToggle(): void;
  children: ReactNode;
}) {
  const state = useMemo(() => ({ expanded: open, disabled: busy }), [open, busy]);
  const containerStyle = useMemo(() => [styles.disclosure, open && styles.disclosureOpen], [open]);
  const headerStyle = useMemo(() => [styles.disclosureHeader, busy && styles.cardDisabled], [busy]);
  return (
    <View style={containerStyle}>
      <PressHighlight
        accessibilityRole="button"
        accessibilityLabel="Custom resolution / refresh rate"
        accessibilityState={state}
        aria-expanded={open}
        disabled={busy}
        onPress={onToggle}
        style={headerStyle}
        highlightStyle={styles.cardPressed}
        testID="virtual-resolution-custom"
      >
        <ThemedSliders size={ICON_SIZE.md} uniProps={open ? foregroundIcon : mutedIcon} />
        <View style={styles.cardCopy}>
          <Text style={styles.cardTitle}>Custom size</Text>
          <Text style={styles.cardDetail}>Your own width, height and refresh rate</Text>
        </View>
        {open ? (
          <ThemedChevronUp size={ICON_SIZE.md} uniProps={mutedIcon} />
        ) : (
          <ThemedChevronDown size={ICON_SIZE.md} uniProps={mutedIcon} />
        )}
      </PressHighlight>
      {open ? <View style={styles.disclosureBody}>{children}</View> : null}
    </View>
  );
}

const TICK = 18;

const styles = StyleSheet.create((theme) => ({
  picker: { gap: theme.spacing[4] },
  group: { gap: theme.spacing[2] },
  groupLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  stack: { gap: theme.spacing[2] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  card: {
    minHeight: 44,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[2],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  cardWide: { alignSelf: "stretch" },
  cardTile: { flexGrow: 1, flexShrink: 1, flexBasis: 140, minWidth: 0 },
  cardSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentTint },
  cardFocused: { borderColor: theme.colors.ring },
  cardPressed: { backgroundColor: theme.colors.surface2 },
  cardDisabled: { opacity: theme.opacity[50] },
  cardRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: theme.spacing[3],
    paddingRight: TICK + theme.spacing[2],
  },
  cardColumn: { gap: theme.spacing[2], paddingRight: 0 },
  cardCopy: { flexShrink: 1, flexGrow: 1, flexBasis: 0, minWidth: 96, gap: 2 },
  // In a tile the copy stacks under the screen shape: it must take its own height, not a
  // zero-height row share that lets the title and detail spill out of the card.
  cardCopyTile: { flexGrow: 0, flexBasis: "auto", minWidth: 0 },
  cardTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  cardDetail: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  cardBadge: { alignSelf: "flex-start" },
  shapeFrame: {
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
  },
  shape: {
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.sm,
    borderWidth: theme.borderWidth[2],
  },
  shapeIdle: { borderColor: theme.colors.foregroundMuted, backgroundColor: theme.colors.surface2 },
  shapeSelected: { borderColor: theme.colors.accent, backgroundColor: theme.colors.surface0 },
  shapeAutomatic: { borderStyle: "dashed" },
  tickOn: {
    position: "absolute",
    top: theme.spacing[2],
    right: theme.spacing[2],
    width: TICK,
    height: TICK,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  tickOff: {
    position: "absolute",
    top: theme.spacing[2],
    right: theme.spacing[2],
    width: TICK,
    height: TICK,
    borderRadius: theme.borderRadius.full,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  disclosure: {
    borderRadius: theme.borderRadius.lg,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
    overflow: "hidden",
  },
  disclosureOpen: { borderColor: theme.colors.accent },
  disclosureHeader: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
  },
  disclosureBody: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    paddingTop: theme.spacing[1],
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
