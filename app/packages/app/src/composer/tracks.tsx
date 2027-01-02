// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { optionalTrailingFits, resolveComposerPillCompact } from "./track-fit";
import {
  MENU_ITEM_HEIGHT,
  MenuRoot,
  MenuSeparator,
  MenuSurface,
  MenuTrigger,
  useMenuContext,
  useMenuDepth,
  type MenuPageDefinition,
  type MenuTriggerState,
} from "@/components/ui/menu";
import { StatusRing } from "@/components/status-ring";
import { StatusWaitingRing } from "@/components/status-ring/waiting";
import { bySizing, resolveLayoutValue } from "@/components/ui/control-geometry";
import {
  HorizontalScrollBoundaryShades,
  useHorizontalScrollBoundary,
} from "@/components/ui/horizontal-scroll-boundary";
import { STATUS_RING_HALO_INSET } from "@/components/status-ring/geometry";
import { CHAT_COLUMN_RAIL_DATASET } from "@/chat-rail";
import { useIsCompactFormFactor } from "@/constants/layout";
import { isWeb } from "@/constants/platform";
import type { ComposerPillsPosition } from "@/hooks/use-settings";
import { usePanelAwareHorizontalScrollGesture } from "@/mobile-panels/gestures";
import { getStatusDotColor } from "@/utils/status-dot-color";
import { STATUS_INDICATOR_FILLED_DOT_SIZE } from "@/utils/status-indicator-geometry";
import type { SidebarStateBucket } from "@/utils/sidebar-agent-state";
import {
  COMPOSER_PILL_CLEARANCE,
  COMPOSER_PILL_MIN_HEIGHT,
  composerPillStyles,
} from "./pill-styles";

/**
 * What the rail measured around the pills: the width the row may use and the width it currently
 * takes. A pill reads both instead of asking what device it is on — a phone with a short row and
 * a desktop pane squeezed beside Explorer are the same problem.
 */
export interface ComposerTrackFit {
  viewportWidth: number | null;
  contentWidth: number | null;
  /** Width the row's pinned queue controls reserve at the right edge. */
  queueInset: number;
}

const ComposerTrackFitContext = createContext<ComposerTrackFit | null>(null);

/**
 * The width the rail measured around its pills, for a pill that needs to cap its own width. A
 * pill mounted outside a rail gets `null` and keeps its natural size.
 */
export function useComposerTrackFit(): ComposerTrackFit | null {
  return useContext(ComposerTrackFitContext);
}

/**
 * The strip of pills where a pane's ambient trackers and plugin actions live.
 *
 * Trackers expose a count and a detail panel; plugin actions expose their own icon and text.
 * Trackers used to be stacked cards, so every one of them pushed the composer further down the
 * pane. Built-in and contributed pills share this one-line rail and its deterministic geometry
 * on every platform.
 *
 * The bar floats over the transcript with no background, so content remains visible underneath.
 * Its host gives the scroll viewport a small bottom inset for as long as the bar is mounted, with
 * or without pills: that keeps the final footer clear, and pills that come and go every turn do not
 * move the transcript.
 */
interface ComposerTrackBarProps {
  children: ReactNode;
  /** Full-width content stacked above the pills, e.g. a live preview of what the agent is doing. */
  above?: ReactNode;
  /** Always-visible control pinned to the row's right edge, e.g. the queue toggle. */
  queue?: ReactNode;
  /** Optional control pinned to the row's right edge; shown only when it fits beside the pills. */
  trailing?: ReactNode;
  /** The same control at its intrinsic size, rendered hidden so fit never depends on layout state. */
  trailingMeasure?: ReactNode;
  trailingKey?: string;
  onTrailingVisibilityChange?: (visible: boolean) => void;
  trackViewportRef?: RefObject<View | null>;
  /**
   * `bottom` floats the rail over the transcript, above the composer. `top` lays it out in flow,
   * on top of the list, so the host reserves no overlay clearance for it.
   */
  placement?: ComposerPillsPosition;
  /** The rail's laid-out height, which the host reserves under the transcript. */
  onHeightChange?: (height: number) => void;
}
interface ComposerTrackLayoutProps extends ComposerTrackBarProps {
  themeMeasureKey: string;
  gap: number;
}

function trackBarDataSet(placement: ComposerPillsPosition) {
  return { ...CHAT_COLUMN_RAIL_DATASET, composerPillsPlacement: placement };
}

export function ComposerTrackBar(props: ComposerTrackBarProps): ReactElement {
  return <ThemedComposerTrackLayout {...props} />;
}

function ComposerTrackLayout({
  children,
  above,
  queue,
  trailing,
  trailingMeasure,
  trailingKey = "",
  onTrailingVisibilityChange,
  trackViewportRef,
  placement = "bottom",
  onHeightChange,
  themeMeasureKey,
  gap,
}: ComposerTrackLayoutProps): ReactElement {
  const compact = useIsCompactFormFactor();
  const scrollGesture = usePanelAwareHorizontalScrollGesture();
  const key = `${trailingKey}\0${themeMeasureKey}`;
  const [rail, setRail] = useState<number | null>(null);
  const [leading, setLeading] = useState<number | null>(null);
  const [intrinsic, setIntrinsic] = useState<{ key: string; width: number } | null>(null);
  const [queueWidth, setQueueWidth] = useState(0);
  const queueInset = queue ? queueWidth + gap : 0;
  const visible =
    Boolean(trailing) &&
    optionalTrailingFits(
      rail === null ? null : rail - queueInset,
      leading,
      intrinsic?.key === key ? intrinsic.width : null,
      gap,
    );
  useEffect(() => {
    onTrailingVisibilityChange?.(visible);
  }, [onTrailingVisibilityChange, visible]);
  const handleRailLayout = useCallback(
    (event: LayoutChangeEvent) => setRail(event.nativeEvent.layout.width),
    [],
  );
  const handleLeadingLayout = useCallback(
    (event: LayoutChangeEvent) => setLeading(event.nativeEvent.layout.width),
    [],
  );
  const handleQueueLayout = useCallback(
    (event: LayoutChangeEvent) => setQueueWidth(event.nativeEvent.layout.width),
    [],
  );
  const handleIntrinsicLayout = useCallback(
    (event: LayoutChangeEvent) => setIntrinsic({ key, width: event.nativeEvent.layout.width }),
    [key],
  );
  const handleBarLayout = useCallback(
    (event: LayoutChangeEvent) => onHeightChange?.(event.nativeEvent.layout.height),
    [onHeightChange],
  );
  const scrollBoundary = useHorizontalScrollBoundary();
  const fit = useMemo<ComposerTrackFit>(
    () => ({ viewportWidth: rail, contentWidth: leading, queueInset }),
    [leading, rail, queueInset],
  );
  return (
    <View
      style={
        placement === "top"
          ? [styles.barTop, compact && styles.barTopCompact]
          : [styles.bar, compact && styles.barCompact]
      }
      dataSet={trackBarDataSet(placement)}
      pointerEvents="box-none"
      onLayout={handleBarLayout}
    >
      {above ? <View style={styles.above}>{above}</View> : null}
      <View
        ref={trackViewportRef}
        style={[
          styles.trackViewport,
          // The pinned controls are absolutely positioned, so they add no height of their own.
          // With no pills in the rail the viewport would be zero tall and they would hang below
          // the bar, under the composer.
          // On top of the list the empty rail keeps its height, so pills that come and go every
          // turn do not move the transcript.
          (placement === "top" || visible || Boolean(queue)) && styles.trailingHeight,
          queueInset ? { paddingRight: queueInset } : undefined,
        ]}
        pointerEvents="box-none"
        onLayout={handleRailLayout}
      >
        <GestureDetector gesture={scrollGesture}>
          <Animated.ScrollView
            testID="composer-track-scroll"
            style={styles.trackScroller}
            horizontal
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            onLayout={scrollBoundary.onLayout}
            onContentSizeChange={scrollBoundary.onContentSizeChange}
            onScroll={scrollBoundary.onScroll}
            scrollEventThrottle={16}
          >
            <View style={styles.track} pointerEvents="box-none" onLayout={handleLeadingLayout}>
              <ComposerTrackFitContext.Provider value={fit}>
                {children}
              </ComposerTrackFitContext.Provider>
            </View>
          </Animated.ScrollView>
        </GestureDetector>
        {trailingMeasure ? (
          <View
            key={key}
            style={styles.measure}
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
            onLayout={handleIntrinsicLayout}
          >
            {trailingMeasure}
          </View>
        ) : null}
        {visible ? (
          <View style={[styles.trailing, queueInset ? { right: queueInset } : undefined]}>
            {trailing}
          </View>
        ) : null}
        {queue ? (
          <View style={styles.queue} onLayout={handleQueueLayout}>
            {queue}
          </View>
        ) : null}
        <HorizontalScrollBoundaryShades
          visible
          backdrop="surface"
          testIDPrefix="composer-track-scroll-shade"
          bottomInset={0}
          leftStyle={scrollBoundary.leftShadeStyle}
          rightStyle={scrollBoundary.rightShadeStyle}
        />
      </View>
    </View>
  );
}

// Mapped leaf pattern: font and gap metrics stay reactive without a hook or imperative theme read.
const ThemedComposerTrackLayout = withUnistyles(ComposerTrackLayout, (theme) => ({
  themeMeasureKey: `${theme.fontSize.sm}\0${theme.fontFamily.ui}`,
  gap: theme.spacing[1],
}));

export interface ComposerTrackPillSegment {
  /** Leading mark — a dot, or the running ring. `null` draws the text on its own. */
  bucket: SidebarStateBucket | null;
  /** Short enough to stay on one line alongside its siblings: "1 failed", "2/7 tasks", "3". */
  text: string;
  /**
   * What the segment keeps when the rail is full: its count, with the word dropped — "5". The
   * mark already carries the state, so the number is all the segment still has to say.
   */
  compactText?: string;
}

export interface ComposerTrackPillProps {
  align?: "start" | "end";
  maxWidth?: number;
  /**
   * The whole pill, left to right, at most one segment per state. One segment is the common case;
   * a tracker whose children are in several states at once gives each state its own mark so none
   * of them is hidden behind the others.
   */
  segments: readonly ComposerTrackPillSegment[];
  /** Sheet header on compact. Popovers never show one. */
  panelTitle: string;
  testID: string;
  /** Spell out anything the segments abbreviate — a bare count reads as nothing out loud. */
  accessibilityLabel?: string;
  /** Keep a compact status readable while neighboring pills give way. */
  preserveLabel?: boolean;
  /**
   * Give up segment labels for their counts once the rail's pills no longer fit. The marks stay,
   * and the accessibility label still spells every state out — only the visible words go.
   */
  compactWhenFull?: boolean;
  /** Panel body. Rendered into a popover on wide screens and a sheet on compact ones. */
  children: ReactNode;
  /** Pages a row can open in place of the list (`ComposerTrackRow` `opensPage`). */
  pages?: readonly MenuPageDefinition[];
}

/**
 * Size of the panel, not the pill: the pill is as wide as its label, the panel is not. The
 * ceiling is generous because the rows carry real content — a subagent's task description, a
 * task's active form — and there is nothing above the composer competing for the space. The
 * surface still shrinks to its content and clamps to the viewport.
 */
const PANEL_MIN_WIDTH = 280;
const PANEL_MAX_WIDTH = 620;
const PANEL_MAX_HEIGHT = 440;
/**
 * Gap between the pill and its panel. Wider than a dropdown's, because the panel is not a menu
 * hanging off a control — it is a surface parked over the composer, and it needs to read as
 * separate from the pill that opened it.
 */
const PANEL_OFFSET = 12;

export function ComposerTrackPill({
  align = "start",
  maxWidth = PANEL_MAX_WIDTH,
  segments,
  panelTitle,
  testID,
  accessibilityLabel,
  preserveLabel = false,
  compactWhenFull = false,
  children,
  pages,
}: ComposerTrackPillProps): ReactElement {
  return (
    <MenuRoot compactMode="sheet">
      <ComposerTrackPillTrigger
        segments={segments}
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? segments.map((segment) => segment.text).join(" ")}
        preserveLabel={preserveLabel}
        compactWhenFull={compactWhenFull}
      />
      <MenuSurface
        side="top"
        align={align}
        offset={PANEL_OFFSET}
        sheetTitle={panelTitle}
        pages={pages}
        minWidth={PANEL_MIN_WIDTH}
        maxWidth={maxWidth}
        maxHeight={PANEL_MAX_HEIGHT}
        scrollable
        testID={`${testID}-panel`}
      >
        {children}
      </MenuSurface>
    </MenuRoot>
  );
}

function ComposerTrackPillTrigger({
  segments,
  testID,
  accessibilityLabel,
  preserveLabel,
  compactWhenFull,
}: {
  segments: readonly ComposerTrackPillSegment[];
  testID: string;
  accessibilityLabel: string;
  preserveLabel: boolean;
  compactWhenFull: boolean;
}): ReactElement {
  const { open } = useMenuContext("ComposerTrackPill");
  const accessibilityState = useMemo(() => ({ expanded: open }), [open]);
  // React Native Web does not map `accessibilityState.expanded` to `aria-expanded`, so the web
  // attribute is set by hand — the same workaround header toggles use.
  const ariaExpandedProps = isWeb ? { "aria-expanded": open } : null;

  const fit = useContext(ComposerTrackFitContext);
  const collapsible =
    compactWhenFull && segments.some((segment) => segment.compactText !== undefined);
  const [compact, setCompact] = useState(false);
  const [ownLayout, setOwnLayout] = useState<{ compact: boolean; width: number } | null>(null);
  const [fullWidth, setFullWidth] = useState<number | null>(null);
  const [compactWidth, setCompactWidth] = useState<number | null>(null);
  // The mode this render used, so `contentWidth` and `ownLayout` are both read in that form.
  const shouldCompact =
    collapsible &&
    resolveComposerPillCompact({
      viewportWidth: fit?.viewportWidth ?? null,
      contentWidth: fit?.contentWidth ?? null,
      ownWidth: ownLayout?.compact === compact ? ownLayout : null,
      fullWidth,
      compactWidth,
      compact,
    });
  useEffect(() => {
    if (shouldCompact !== compact) {
      setCompact(shouldCompact);
    }
  }, [compact, shouldCompact]);
  const handleOwnLayout = useCallback(
    (event: LayoutChangeEvent) => {
      setOwnLayout({ compact, width: event.nativeEvent.layout.width });
    },
    [compact],
  );
  const handleFullLayout = useCallback(
    (event: LayoutChangeEvent) => setFullWidth(event.nativeEvent.layout.width),
    [],
  );
  const handleCompactLayout = useCallback(
    (event: LayoutChangeEvent) => setCompactWidth(event.nativeEvent.layout.width),
    [],
  );
  const pillStyle = useCallback(
    ({ hovered, pressed, open: isOpen }: MenuTriggerState) => [
      composerPillStyles.body,
      preserveLabel && styles.preserveLabel,
      (hovered || pressed || isOpen) && composerPillStyles.bodyActive,
    ],
    [preserveLabel],
  );

  const renderSegments = useCallback(
    (mode: "labelled" | "compact", withTestIDs: boolean, active: boolean) => (
      <View style={styles.segments}>
        {segments.map((segment, index) => (
          <View
            key={segment.bucket ?? "plain"}
            style={styles.segment}
            testID={withTestIDs ? `${testID}-segment-${index}` : undefined}
          >
            <ComposerTrackMark bucket={segment.bucket} />
            <Text
              style={
                active
                  ? [composerPillStyles.label, composerPillStyles.labelActive]
                  : composerPillStyles.label
              }
              numberOfLines={1}
            >
              {mode === "compact" ? (segment.compactText ?? segment.text) : segment.text}
            </Text>
          </View>
        ))}
      </View>
    ),
    [segments, testID],
  );

  return (
    <>
      <MenuTrigger
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={accessibilityState}
        {...ariaExpandedProps}
        onLayout={handleOwnLayout}
        style={pillStyle}
      >
        {renderSegments(compact ? "compact" : "labelled", true, open)}
      </MenuTrigger>
      {collapsible ? (
        // Off-screen copies of both forms. They never take part in the row's layout, so the
        // labelled width stays available after the visible pill has dropped its words.
        <View
          style={styles.measurePill}
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          aria-hidden
        >
          <View style={composerPillStyles.body} onLayout={handleFullLayout}>
            {renderSegments("labelled", false, false)}
          </View>
          <View style={composerPillStyles.body} onLayout={handleCompactLayout}>
            {renderSegments("compact", false, false)}
          </View>
        </View>
      ) : null}
    </>
  );
}

/**
 * Actions that apply to the whole panel rather than one row — bulk archive today. Still rows:
 * they live on a menu surface, and a bordered button inside a list of menu items reads as a
 * foreign object. The divider is what separates them from the list, not their chrome.
 *
 * They go above the rows because the pointer arrives from the pill below. Reaching a bulk action
 * means travelling past every row it affects, which is the right price for it, and it cannot sit
 * under a thumb that was aiming for the nearest subagent.
 */
export function ComposerTrackActions({
  children,
  /** False when the list below is empty — a divider with nothing under it separates nothing. */
  divided = true,
}: {
  children: ReactNode;
  divided?: boolean;
}): ReactElement {
  return (
    <>
      {children}
      {divided ? <MenuSeparator /> : null}
    </>
  );
}

export interface ComposerTrackRowProps {
  /** A function child receives the row's own hover/press state, for hover-revealed actions. */
  children: ReactNode | ((state: { active: boolean }) => ReactNode);
  /** Rows that open something are pressable and fill on press or hover. A read-only row is not. */
  onPress?: () => void;
  /**
   * Dismiss the panel when this row is chosen. Same name, same default as `MenuItem`, because it
   * is the same decision: a row that navigates away is done with the panel, a row whose result
   * lands inside the panel is not.
   */
  closeOnSelect?: boolean;
  /**
   * A page of the panel this row opens in place of the list, instead of running `onPress`. The
   * panel stays open: Back returns to the list.
   */
  opensPage?: string;
  disabled?: boolean;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * One line in a track panel. Every track uses it, so a subagent and a task sit on the same rail
 * and the same rhythm however different their contents are — the panels are one surface family,
 * not one design per tracker.
 *
 * Hover lives on the outer plain View and press on the inner Pressable, per docs/hover.md: rows
 * carry action buttons, and a Pressable tracking its own hover fights every Pressable inside it.
 *
 * A press is a menu selection, not a bare callback: the panel is a menu surface, so dismissal —
 * and on iOS the wait for UIKit to finish tearing the sheet down before the action runs — belongs
 * to the engine that opened it. The row only decides whether choosing it ends the panel.
 */
export function ComposerTrackRow({
  children,
  onPress,
  closeOnSelect = true,
  opensPage,
  disabled = false,
  accessibilityLabel,
  testID,
}: ComposerTrackRowProps): ReactElement {
  const { selectItem, openSub } = useMenuContext("ComposerTrackRow");
  const depth = useMenuDepth();
  const [hovered, setHovered] = useState(false);
  const handlePointerEnter = useCallback(() => setHovered(true), []);
  const handlePointerLeave = useCallback(() => setHovered(false), []);
  const handleSelect = useCallback(() => {
    console.log(`MODALDBG row-press ${testID}`);
    if (opensPage) {
      selectItem(() => openSub({ id: opensPage, depth }), false);
      return;
    }
    selectItem(onPress, closeOnSelect);
  }, [closeOnSelect, depth, onPress, openSub, opensPage, selectItem, testID]);

  const itemDataSet = useMemo(
    () => ({ menuItem: "true", menuDisabled: disabled ? "true" : "false" }),
    [disabled],
  );

  const renderRow = useCallback(
    (active: boolean) => (
      <View style={active ? styles.rowActive : styles.row}>
        {typeof children === "function" ? children({ active }) : children}
      </View>
    ),
    [children],
  );
  const renderPressed = useCallback(
    ({ pressed }: { pressed: boolean }) => renderRow(hovered || pressed),
    [hovered, renderRow],
  );

  if (!onPress && !opensPage) {
    return (
      <View accessibilityLabel={accessibilityLabel} testID={testID}>
        {renderRow(false)}
      </View>
    );
  }

  return (
    <View onPointerEnter={handlePointerEnter} onPointerLeave={handlePointerLeave}>
      <Pressable
        accessibilityRole="menuitem"
        dataSet={itemDataSet}
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        disabled={disabled}
        onPress={handleSelect}
      >
        {renderPressed}
      </Pressable>
    </View>
  );
}

/**
 * A segment's state mark. Running is the ring every other running indicator in the app uses; the
 * rest are the dot it grows from.
 *
 * Each one is sized to the glyph you can see rather than to a slot wide enough for the largest of
 * them. The mark leads the pill, so a box wider than its glyph is padding on both sides at once:
 * it holds the dot off the pill's leading edge while the label runs flush to the trailing one, and
 * it opens a gap to its own label as wide as the gap to the next segment. The ring's halo is
 * knockout for marks that sit on top of an icon, and nothing sits under this one, so it comes off
 * too — leaving every mark's visible edge on the same rail whatever state it is in.
 */
export function ComposerTrackMark({
  bucket,
}: {
  bucket: SidebarStateBucket | null;
}): ReactElement | null {
  if (!bucket) {
    return null;
  }
  if (bucket === "running") {
    return (
      <View style={styles.ringMark}>
        <StatusRing />
      </View>
    );
  }
  if (bucket === "waiting") {
    return (
      <View style={styles.ringMark}>
        <StatusWaitingRing />
      </View>
    );
  }
  return <View style={dotColorStyle(bucket)} />;
}

function dotColorStyle(bucket: Exclude<SidebarStateBucket, "running" | "waiting">) {
  switch (bucket) {
    case "needs_input":
      return styles.dotNeedsInput;
    case "failed":
      return styles.dotFailed;
    case "attention":
      return styles.dotAttention;
    case "done":
      return styles.dotDone;
  }
}

const styles = StyleSheet.create((theme) => {
  // Colours come from the one bucket-to-colour map so the pill cannot drift from the status dots
  // everywhere else, and are baked into each variant so the style prop stays a stable object.
  const statusDot = (bucket: Exclude<SidebarStateBucket, "running" | "waiting">) => ({
    width: STATUS_INDICATOR_FILLED_DOT_SIZE,
    height: STATUS_INDICATOR_FILLED_DOT_SIZE,
    borderRadius: theme.borderRadius.full,
    backgroundColor: getStatusDotColor({ theme, bucket, showDoneAsInactive: true }) ?? undefined,
  });

  // The rail every panel row sits on: inset from the panel edge so the fill is a rounded block
  // inside it, and tall enough that revealing an action button cannot resize the row.
  //
  // Touch and pointer sizing differ here and only here. A finger needs the row a menu row gets
  // on touch (`MENU_ITEM_HEIGHT` is always its touch value at `xs`); a pointer does not, and the
  // popover keeps its density.
  const trackRow = {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    minHeight: bySizing({
      touch: resolveLayoutValue(MENU_ITEM_HEIGHT, { compactLayout: true }),
      pointer: 32,
    }),
    marginHorizontal: theme.spacing[1],
    paddingHorizontal: theme.spacing[2],
    paddingVertical: bySizing({ touch: theme.spacing[2], pointer: theme.spacing[1] }),
    borderRadius: theme.borderRadius.md,
  } as const;

  return {
    bar: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: "center",
      paddingHorizontal: theme.spacing[4],
      paddingBottom: COMPOSER_PILL_CLEARANCE.wide,
    },
    barCompact: {
      paddingBottom: COMPOSER_PILL_CLEARANCE.compact,
    },
    // On top of the list: part of the layout, so the transcript starts below it.
    barTop: {
      alignItems: "center",
      alignSelf: "stretch",
      paddingHorizontal: theme.spacing[4],
      paddingTop: COMPOSER_PILL_CLEARANCE.wide,
    },
    barTopCompact: {
      paddingTop: COMPOSER_PILL_CLEARANCE.compact,
    },
    // The bar already pads its sides, and the content brings its own rail.
    above: { alignSelf: "stretch", marginHorizontal: -theme.spacing[4] },
    trackViewport: {
      width: "100%",
      maxWidth: theme.contentMaxWidth,
      minWidth: 0,
      flexGrow: 0,
      flexShrink: 1,
    },
    // Only as wide as its pills, so the rest of the row passes touches to the transcript. The
    // scroller can't use box-none for that: Android's horizontal ScrollView won't scroll with it.
    trackScroller: {
      alignSelf: "flex-start",
      // Web sizes a flex-start scroller to its content, so without a cap it overflows the bar.
      maxWidth: "100%",
    },
    track: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing[1],
    },
    trailing: { position: "absolute", right: 0, flexShrink: 0 },
    queue: { position: "absolute", right: 0, flexShrink: 0 },
    measure: { position: "absolute", right: 0, opacity: 0, flexShrink: 0 },
    // Two intrinsic copies of one pill, stacked at the row's leading edge. Absolute, so they add
    // nothing to the content width the decision is made against.
    measurePill: {
      position: "absolute",
      left: 0,
      top: 0,
      opacity: 0,
      alignItems: "flex-start",
    },
    trailingHeight: { minHeight: COMPOSER_PILL_MIN_HEIGHT },
    preserveLabel: { flexShrink: 0 },
    row: trackRow,
    rowActive: { ...trackRow, backgroundColor: theme.colors.surface2 },
    // Segments sit twice as far apart as a mark sits from its own text, so a count reads as
    // belonging to the mark on its left rather than to the words on its right.
    segments: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 1,
      minWidth: 0,
      gap: theme.spacing[4],
    },
    segment: {
      flexDirection: "row",
      alignItems: "center",
      flexShrink: 1,
      minWidth: 0,
      gap: theme.spacing[2],
    },
    // Trims the ring's halo so the circle you can see is the box, like the dot's box is the dot.
    ringMark: {
      margin: -STATUS_RING_HALO_INSET,
    },
    dotNeedsInput: statusDot("needs_input"),
    dotFailed: statusDot("failed"),
    dotAttention: statusDot("attention"),
    dotDone: statusDot("done"),
  };
});
