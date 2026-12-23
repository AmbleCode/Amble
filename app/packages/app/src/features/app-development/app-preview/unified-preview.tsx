import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { View } from "react-native";
import Columns2 from "lucide-react-native/icons/columns-2";
import MonitorPlay from "lucide-react-native/icons/monitor-play";
import Smartphone from "lucide-react-native/icons/smartphone";
import { StyleSheet } from "react-native-unistyles";
import { RetainedPanel, useRetainedPanelActive } from "@/components/retained-panel";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { PreviewActionHint } from "./toolbar-layout";
import { PreviewHeader } from "./shared-header";
import type { PreviewLayout, PreviewSide } from "./unified-preview-state";

/** The three ways one preview screen can show the app, named by what they show. */
export const UNIFIED_PREVIEW_LAYOUT_OPTIONS: { value: PreviewLayout; label: string }[] = [
  { value: "script", label: "Script" },
  { value: "both", label: "Both" },
  { value: "native", label: "Native" },
];

const LAYOUT_ICONS: Record<PreviewLayout, typeof MonitorPlay> = {
  script: MonitorPlay,
  native: Smartphone,
  both: Columns2,
};

const LAYOUT_HINTS: Record<PreviewLayout, string> = {
  script: "Show the app running in a browser",
  native: "Show the app running in a simulator",
  both: "Show the browser app and the simulator side by side",
};

export const UNIFIED_PREVIEW_NAV_TEST_ID = "unified-preview-nav";
export const UNIFIED_PREVIEW_SIDE_TEST_ID = "unified-preview-side-switch";
export const unifiedPreviewLayoutTestId = (layout: PreviewLayout) =>
  `unified-preview-layout-${layout}`;
export const unifiedPreviewSideTestId = (side: PreviewSide) => `unified-preview-side-${side}`;

function layoutIcon(layout: PreviewLayout) {
  const Icon = LAYOUT_ICONS[layout];
  return ({ color, size }: { color: string; size: number }) => <Icon color={color} size={size} />;
}

function layoutOptions() {
  return UNIFIED_PREVIEW_LAYOUT_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
    icon: layoutIcon(option.value),
    testID: unifiedPreviewLayoutTestId(option.value),
  }));
}

/**
 * The arrangement switch at the top of a preview. It is one control in both the
 * stopped and running states, so the person can change how the app is shown without
 * stopping anything they already started. Choosing is a presentation choice; it
 * keeps each side's existing lifecycle.
 */
export function UnifiedPreviewLayoutSwitch({
  layout,
  onLayoutChange,
  compact = false,
}: {
  layout: PreviewLayout;
  onLayoutChange(layout: PreviewLayout): void;
  compact?: boolean;
}) {
  return (
    <View style={styles.switchSlot}>
      <PreviewActionHint label={LAYOUT_HINTS[layout]}>
        <View>
          <SegmentedControl
            onValueChange={onLayoutChange}
            options={layoutOptions()}
            size={compact ? "md" : "sm"}
            testID="unified-preview-layout-switch"
            value={layout}
          />
        </View>
      </PreviewActionHint>
    </View>
  );
}

/**
 * The compact sub-switch a `both` layout uses. Two options only: the same two
 * children, one of them readable. The hidden one stays mounted and inactive, so
 * the browser app and the simulator keep running while the person reads the other.
 */
function UnifiedPreviewSideSwitch({
  side,
  onSideChange,
}: {
  side: PreviewSide;
  onSideChange(side: PreviewSide): void;
}) {
  const options = (["script", "native"] as const).map((value) => ({
    value,
    label: value === "script" ? "Script" : "Native",
    icon: layoutIcon(value),
    testID: unifiedPreviewSideTestId(value),
  }));
  return (
    <View style={styles.subSwitchRow} testID={UNIFIED_PREVIEW_SIDE_TEST_ID}>
      <SegmentedControl onValueChange={onSideChange} options={options} size="md" value={side} />
    </View>
  );
}

/**
 * One preview screen with a Script side and a Native side. Both sides stay mounted
 * once they exist, and the side that is not showing is inactive, so hidden native
 * polling and input pause instead of running behind the app the person is reading.
 *
 * The two sides arrive as render callbacks rather than elements: neither side owns
 * this screen's layout, and the layout decides which one mounts.
 */
export function UnifiedPreviewFrame({
  layout,
  onLayoutChange,
  renderScript,
  renderNative,
  compact = false,
  onSideShown,
  testID = "unified-preview-frame",
}: {
  layout: PreviewLayout;
  onLayoutChange(layout: PreviewLayout): void;
  renderScript(): ReactNode;
  /** Null until the Native side has been shown once and has an identity. */
  renderNative(): ReactNode;
  compact?: boolean;
  onSideShown?(side: PreviewSide): void;
  testID?: string;
}) {
  // Which single side a compact `both` reveals. Presentation only, so it stays in
  // this screen's state and is never persisted onto the tab.
  const [side, setSide] = useState<PreviewSide>("script");
  const parentActive = useRetainedPanelActive();
  const split = layout === "both" && !compact;
  const scriptActive = split || (layout === "both" ? side === "script" : layout === "script");
  const nativeActive = split || (layout === "both" ? side === "native" : layout === "native");
  const mounted = useRef({ script: false, native: false });
  if (parentActive && scriptActive) mounted.current.script = true;
  if (parentActive && nativeActive) mounted.current.native = true;
  useEffect(() => {
    if (!parentActive) return;
    if (scriptActive) onSideShown?.("script");
    if (nativeActive) onSideShown?.("native");
  }, [parentActive, scriptActive, nativeActive, onSideShown]);
  const navigation = useMemo(
    () => (
      <UnifiedPreviewLayoutSwitch
        compact={compact}
        layout={layout}
        onLayoutChange={onLayoutChange}
      />
    ),
    [compact, layout, onLayoutChange],
  );
  return (
    <View style={styles.frame} testID={testID}>
      <PreviewHeader
        enabled={!compact && layout === "script" && parentActive}
        navigationStyle={styles.nav}
        navigation={navigation}
      >
        {layout === "both" && compact ? (
          <UnifiedPreviewSideSwitch onSideChange={setSide} side={side} />
        ) : null}
        <View style={[styles.body, split && styles.split]} testID="unified-preview-content">
          <RetainedPanel active={scriptActive} style={styles.half} testID="unified-preview-script">
            {mounted.current.script ? renderScript() : null}
          </RetainedPanel>
          <RetainedPanel
            active={nativeActive}
            style={[styles.half, split && styles.nativeHalf]}
            testID="unified-preview-native"
          >
            {mounted.current.native ? renderNative() : null}
          </RetainedPanel>
        </View>
      </PreviewHeader>
    </View>
  );
}

export interface UnifiedScriptSurfaceProps {
  /** The script guest this preview screen owns. It is created once, on demand. */
  browserId: string;
  /**
   * Reveal the Native side. The Script start screen offers it only where a native
   * app exists, so a project without one has nothing to reveal.
   */
  onShowNative?(): void;
}

export type UnifiedScriptSurfaceComponent = ComponentType<UnifiedScriptSurfaceProps>;

const ScriptSurfaceContext = createContext<UnifiedScriptSurfaceComponent | null>(null);

/**
 * Lets a feature render the script side without importing the desktop browser
 * panel. The panel owner provides it, so the guest, the toolbar and the start
 * action keep one implementation.
 */
export function UnifiedScriptSurfaceProvider({
  value,
  children,
}: {
  value: UnifiedScriptSurfaceComponent;
  children: ReactNode;
}) {
  return <ScriptSurfaceContext value={value}>{children}</ScriptSurfaceContext>;
}

export function useUnifiedScriptSurface(): UnifiedScriptSurfaceComponent | null {
  return useContext(ScriptSurfaceContext);
}

const styles = StyleSheet.create((theme) => ({
  frame: { flex: 1, minHeight: 0, width: "100%" },
  nav: {
    justifyContent: "flex-start",
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  switchSlot: { flexDirection: "row", alignItems: "center" },
  body: { flex: 1, minHeight: 0 },
  subSwitchRow: {
    justifyContent: "flex-start",
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[2],
    borderBottomWidth: theme.borderWidth[1],
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.surface0,
  },
  split: { flex: 1, minHeight: 0, flexDirection: "row" },
  half: { flex: 1, minWidth: 0 },
  nativeHalf: { borderLeftWidth: theme.borderWidth[1], borderLeftColor: theme.colors.border },
}));
