// One tile of the Home grid: a picture with no box around it, a name, and a dot only for a state
// that needs the person or is live. A ring shows only for keyboard focus and a held or aimed-at
// tile. Tap opens; right-click, touch-and-hold, the corner button and the screen reader's action
// open the menu; a held tile can be dropped on another.
// Based on kaishi00/hermes-conduit (MIT), Conduit/Views/V2/V2BotsHome.swift and BotFaceShape.swift.
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Text,
  View,
  type AccessibilityActionEvent,
  type PressableStateCallbackType,
  type StyleProp,
  type View as ViewType,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { StyleSheet } from "react-native-unistyles";
import { PressHighlight } from "@/components/ui/press-highlight";
import { isWeb } from "@/constants/platform";
import { usePointerCapabilities } from "@/hooks/pointer-capabilities";
import { getStatusDotColor } from "@/utils/status-dot-color";
import { useBotsStrings } from "../kit/strings";
import { UnreadDot } from "../unread-dot";
import type { TileMerge } from "./tile-merge";
import type { TileSignal } from "./tile-model";

/** How long a finger rests on a tile before it lifts. */
const HOLD_MS = 300;
/** Movement under this is a hold, over it a drag. */
const SLOP = 8;

/** What the tile's menu is opened with; the caller draws its own items. */
export interface TileMenuProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  triggerStyle: StyleProp<ViewStyle>;
  triggerProps: { onFocus(): void; onBlur(): void };
}

export interface TileKeyEvent {
  key: string;
  preventDefault(): void;
}

export interface BotGridTileProps {
  testID: string;
  /** Names the button itself, where a place's tests and tools look for it. */
  pressTestID?: string;
  name: string;
  /** What a screen reader is told: the name and every state the dot stands for. */
  label: string;
  face: ReactNode;
  faceSize: number;
  signal: TileSignal;
  unreadTestID?: string | null;
  selected?: boolean;
  cellStyle: StyleProp<ViewStyle>;
  onOpen(): void;
  menu(props: TileMenuProps): ReactNode;
  /** Present for a Bot that can be held over another. */
  merge?: TileMerge | null;
  /** This tile's Bot, and its own key where the Bot is drawn more than once. */
  botId?: string;
  slot?: string;
  setRef?(node: ViewType | null): void;
  onKeyDown?(event: TileKeyEvent): void;
}

/** The bar on the side of a tile where the Bot in hand would be moved. */
function InsertMark({
  insert,
  botId,
  testID,
}: {
  insert: TileMerge["insert"] | undefined;
  botId: string | undefined;
  testID: string;
}) {
  if (!insert || insert.id !== botId) return null;
  const side = insert.place === "before" ? styles.insertBefore : styles.insertAfter;
  return (
    <View
      pointerEvents="none"
      style={[styles.insert, side]}
      testID={`${testID}-insert-${insert.place}`}
    />
  );
}

export function BotGridTile({
  testID,
  pressTestID,
  name,
  label,
  face,
  faceSize,
  signal,
  unreadTestID,
  selected = false,
  cellStyle,
  onOpen,
  menu,
  merge,
  botId,
  slot,
  setRef,
  onKeyDown,
}: BotGridTileProps) {
  const { t } = useBotsStrings();
  const { finePointer } = usePointerCapabilities();
  const [menuOpen, setMenuOpen] = useState(false);
  const [near, setNear] = useState(false);
  const [focused, setFocused] = useState(false);
  const [lifted, setLifted] = useState(false);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const moved = useRef(false);
  const held = useRef(false);
  /** A drag or a hold ends with a press on some platforms; that press opens nothing. */
  const swallowUntil = useRef(0);
  const mouse = isWeb && finePointer;
  const draggable = Boolean(merge && botId);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan().runOnJS(true).maxPointers(1);
    // A mouse drags at once; a finger holds first, so the page still scrolls under it.
    if (mouse) pan.minDistance(SLOP).enabled(draggable);
    else pan.activateAfterLongPress(HOLD_MS);
    return pan
      .onStart(() => {
        held.current = true;
        moved.current = mouse;
        setLifted(true);
        if (draggable) merge?.lift(botId!);
      })
      .onUpdate((event) => {
        if (Math.hypot(event.translationX, event.translationY) > SLOP) moved.current = true;
        if (!draggable || !moved.current) return;
        x.value = event.translationX;
        y.value = event.translationY;
        merge?.move(event.absoluteX, event.absoluteY);
      })
      .onEnd((event, success) => {
        if (!success) return;
        if (!moved.current) setMenuOpen(true);
        else if (draggable) {
          // A quick flick can end before any update says where it was let go.
          merge?.move(event.absoluteX, event.absoluteY);
          merge?.drop();
        }
      })
      .onFinalize(() => {
        if (!held.current) return;
        held.current = false;
        swallowUntil.current = Date.now() + 350;
        x.value = 0;
        y.value = 0;
        setLifted(false);
        if (draggable) merge?.cancel();
      });
  }, [botId, draggable, merge, mouse, x, y]);

  const carried = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }],
  }));
  const press = useCallback(() => {
    if (Date.now() < swallowUntil.current) return;
    onOpen();
  }, [onOpen]);
  const register = merge?.register;
  const place = useCallback(
    (node: ViewType | null) => {
      if (register && botId) register(slot ?? botId, botId, node);
    },
    [register, botId, slot],
  );
  const enter = useCallback(() => setNear(true), []);
  const leave = useCallback(() => setNear(false), []);
  const focus = useCallback(() => setFocused(true), []);
  const blur = useCallback(() => setFocused(false), []);
  const contextMenu = useCallback((event: { preventDefault(): void }) => {
    event.preventDefault();
    setMenuOpen(true);
  }, []);
  const webProps = useMemo(
    () =>
      isWeb ? { onContextMenu: contextMenu, onPointerEnter: enter, onPointerLeave: leave } : null,
    [contextMenu, enter, leave],
  );
  const actions = useMemo(
    () => [{ name: "longpress", label: t("More actions for {{name}}", { name }) }],
    [name, t],
  );
  const onAction = useCallback((event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === "longpress") setMenuOpen(true);
  }, []);
  const state = useMemo(() => ({ selected }), [selected]);
  const keys = useMemo(() => (onKeyDown ? { onKeyDown } : null), [onKeyDown]);
  const triggerProps = useMemo(() => ({ onFocus: focus, onBlur: blur }), [focus, blur]);
  const style = useCallback(
    ({ pressed }: PressableStateCallbackType) => [styles.tile, pressed && styles.pressed],
    [],
  );

  const target = Boolean(botId) && merge?.targetId === botId;
  const radius = Math.round((faceSize + 8) * 0.2857);
  const ringStyle = useMemo(() => [styles.ring, { borderRadius: radius }], [radius]);
  // Sits on the edge of a round face, about 45 degrees down from its centre.
  const corner = Math.max(0, Math.round(4 + faceSize * 0.146 - 7));
  const dotPlace = useMemo(() => ({ right: corner, bottom: corner }), [corner]);
  const frameStyle = useMemo(
    () => [styles.faceFrame, { width: faceSize + 8, height: faceSize + 8 }],
    [faceSize],
  );
  const revealed = near || focused || menuOpen;
  const triggerStyle = useMemo(
    () => [
      styles.more,
      !revealed && styles.moreHidden,
      !revealed && !finePointer && styles.moreInert,
    ],
    [revealed, finePointer],
  );

  return (
    <View style={[cellStyle, lifted && styles.raised]} testID={testID} {...webProps}>
      <GestureDetector gesture={gesture} touchAction="pan-y" userSelect="none">
        <Animated.View style={carried} collapsable={false}>
          <View ref={place} collapsable={false}>
            <PressHighlight
              ref={setRef}
              testID={pressTestID}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={state}
              aria-current={selected ? true : undefined}
              accessibilityActions={actions}
              onAccessibilityAction={onAction}
              onPress={press}
              onFocus={focus}
              onBlur={blur}
              style={style}
              {...keys}
            >
              <View style={frameStyle}>
                <View
                  pointerEvents="none"
                  style={[
                    ringStyle,
                    focused && styles.ringFocused,
                    (target || lifted) && styles.ringTarget,
                  ]}
                />
                <View style={signal === "offline" && styles.faceOffline}>{face}</View>
                {unreadTestID ? <UnreadDot testID={unreadTestID} /> : null}
                {signal ? (
                  <View
                    pointerEvents="none"
                    style={[styles.dot, dotPlace, styles[signal]]}
                    testID={`${testID}-signal-${signal}`}
                  />
                ) : null}
              </View>
              <Text
                style={[styles.name, selected && styles.nameSelected]}
                numberOfLines={2}
                ellipsizeMode="tail"
              >
                {name}
              </Text>
            </PressHighlight>
          </View>
        </Animated.View>
      </GestureDetector>
      <InsertMark insert={merge?.insert} botId={botId} testID={testID} />
      {menu({ open: menuOpen, onOpenChange: setMenuOpen, triggerStyle, triggerProps })}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  raised: { zIndex: 2 },
  tile: {
    alignItems: "center",
    gap: theme.spacing[1.5],
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[1],
    borderRadius: theme.borderRadius.lg,
  },
  pressed: { opacity: 0.7 },
  faceFrame: { alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 2,
    borderColor: "transparent",
  },
  ringFocused: { borderColor: theme.colors.ring },
  ringTarget: { borderColor: theme.colors.accent },
  insert: {
    position: "absolute",
    top: theme.spacing[2],
    bottom: theme.spacing[2],
    width: 3,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.accent,
  },
  insertBefore: { left: 0 },
  insertAfter: { right: 0 },
  faceOffline: { opacity: theme.opacity[50] },
  dot: {
    position: "absolute",
    width: 14,
    height: 14,
    borderRadius: theme.borderRadius.full,
    borderWidth: 2,
    borderColor: theme.colors.surface0,
  },
  approval: {
    backgroundColor: getStatusDotColor({ theme, bucket: "needs_input" }) ?? undefined,
  },
  limit: { backgroundColor: getStatusDotColor({ theme, bucket: "needs_input" }) ?? undefined },
  failed: { backgroundColor: getStatusDotColor({ theme, bucket: "failed" }) ?? undefined },
  working: { backgroundColor: getStatusDotColor({ theme, bucket: "running" }) ?? undefined },
  done: { backgroundColor: getStatusDotColor({ theme, bucket: "attention" }) ?? undefined },
  // Hollow, so it reads apart from the filled dots without its colour.
  offline: { backgroundColor: theme.colors.surface0, borderColor: theme.colors.foregroundMuted },
  name: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    textAlign: "center",
  },
  // The current Bot, marked on its name since no box is drawn.
  nameSelected: { color: theme.colors.accent, fontWeight: theme.fontWeight.semibold },
  more: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  moreHidden: { opacity: 0 },
  moreInert: { pointerEvents: "none" },
}));
