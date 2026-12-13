// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import {
  BottomSheetModal as GorhomBottomSheetModal,
  type BottomSheetModalProps,
  type BottomSheetBackdropProps,
  useBottomSheetModalInternal,
  useBottomSheetInternal,
} from "@gorhom/bottom-sheet";
import React from "react";
import { AppState } from "react-native";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDismissibleOverlay } from "@/components/ui/overlay-dismissal";
import type { ElementRef, ReactNode } from "react";
import { systemBackPress } from "./back-press";
import {
  type BottomSheetController,
  createBottomSheetVisibilityTracker,
} from "./visibility-tracker";
import {
  BottomSheetScope,
  type AttachSheetContentDrag,
  type SheetContentDragGesture,
} from "@/components/ui/bottom-sheet-scope";
import { runOnJS, useAnimatedReaction, useSharedValue } from "react-native-reanimated";
import { SheetBackdrop } from "./sheet-backdrop";

type GorhomBottomSheetModalMethods = ElementRef<typeof GorhomBottomSheetModal>;

// Longer than any Gorhom present/dismiss animation, so the resync only fires once a real
// transition should have settled.
const SHEET_RESYNC_WATCHDOG_MS = 1_000;

/**
 * Re-establishes React context on the far side of the portal.
 *
 * `@gorhom/portal` is not a React portal. It stores the element and a host elsewhere in the tree
 * renders it, so context resolves at the *host's* position: everything provided between
 * `PortalProvider` (see `app/_layout.tsx`) and this sheet is invisible to its content. React
 * cannot copy contexts reflectively, so the only way across is to render the providers again —
 * with values captured out here, where they are still readable.
 *
 * Write it as a closure over what you already have:
 *
 * ```tsx
 * const contextBridge = useCallback<ContextBridge>(
 *   (content) => <ThingContext.Provider value={thing}>{content}</ThingContext.Provider>,
 *   [thing],
 * );
 * ```
 */
export type ContextBridge = (children: ReactNode) => ReactNode;

type IsolatedBottomSheetModalProps = Omit<
  BottomSheetModalProps,
  "enableDismissOnClose" | "stackBehavior" | "children" | "backdropComponent"
> & {
  /**
   * Whether closing (drag, backdrop, Back) also dismisses, which unmounts the content. Default
   * true: the owner hears `onDismiss` and drops its state. Pass `false` for a sheet whose close the
   * owner may veto: it parks at index -1 with its content mounted, the owner hears `onClosed`,
   * and either snaps it back or unmounts it, which dismisses it from the stack.
   */
  enableDismissOnClose?: boolean;
  /** Remove a parked retained sheet from Gorhom's input stack without unmounting its portal. */
  retainOnClose?: boolean;
  /**
   * Nodes only. Gorhom also accepts a render function, but nothing here uses it and a bridge
   * would have to reach around it.
   */
  children?: ReactNode;
  presentation?: "push" | "replace";
  /** Show a dismissible backdrop. Its interaction belongs to the modal stack. */
  backdropOpacity?: number;
  /**
   * Required, and `null` is a real answer: a sheet that needs nothing from its call site should
   * have to say so. The failure it prevents is invisible until someone adds a `useContext` deep
   * inside the sheet and it throws on device only.
   */
  contextBridge: ContextBridge | null;
  /**
   * Runs when a close animation settles at the closed detent, whoever started it.
   *
   * Gorhom reports that through `onChange(-1)`, but skips `onChange` when its index bookkeeping
   * already reads -1. An interrupted mount animation leaves it there, so the next close ends where
   * it began and the owner never hears about it. Watch this signal, not `onChange`, when a close
   * the owner may veto still has to reach the owner.
   */
  onClosed?: () => void;
};

export type IsolatedBottomSheetModalRef = GorhomBottomSheetModalMethods;

export const IsolatedBottomSheetModal = forwardRef<
  IsolatedBottomSheetModalRef,
  IsolatedBottomSheetModalProps
>(function IsolatedBottomSheetModal(props, ref) {
  // Gorhom puts this ref into its provider queue and reads `.current` for stack operations.
  // A callback ref accepts the handle but leaves that queue unable to dismiss or restore it.
  const modalRef = useRef<GorhomBottomSheetModalMethods>(null);
  useImperativeHandle(
    ref,
    () => ({
      present: (...args) => modalRef.current?.present(...args),
      dismiss: (...args) => modalRef.current?.dismiss(...args),
      snapToIndex: (...args) => modalRef.current?.snapToIndex(...args),
      snapToPosition: (...args) => modalRef.current?.snapToPosition(...args),
      expand: (...args) => modalRef.current?.expand(...args),
      collapse: (...args) => modalRef.current?.collapse(...args),
      close: (...args) => modalRef.current?.close(...args),
      forceClose: (...args) => modalRef.current?.forceClose(...args),
    }),
    [],
  );
  const {
    children,
    presentation = "push",
    contextBridge,
    backdropOpacity,
    enableDismissOnClose = true,
    retainOnClose = false,
    onClosed,
    waitFor,
    simultaneousHandlers,
    ...bottomSheetProps
  } = props;

  const retainedName = useId();
  const modalName = bottomSheetProps.name ?? `amble-retained-${retainedName}`;
  const [parked, setParked] = useState(false);
  const originalOnChange = bottomSheetProps.onChange;
  const onChange = useCallback<NonNullable<BottomSheetModalProps["onChange"]>>(
    (...args) => {
      if (retainOnClose) setParked(args[0] === -1);
      originalOnChange?.(...args);
    },
    [retainOnClose, originalOnChange],
  );

  // State, not a ref the child fills in: Gorhom builds its pan once per `waitFor`, and RNGH reads
  // the ref's handler tag only then. Registering hands Gorhom a new `waitFor`, so a drag that
  // mounts after the sheet (content still loading) still gets the relation.
  const [contentDragGesture, setContentDragGesture] = useState<SheetContentDragGesture>();
  const attachContentDrag = useCallback<AttachSheetContentDrag>((gesture) => {
    setContentDragGesture(gesture);
    return () => setContentDragGesture((current) => (current === gesture ? undefined : current));
  }, []);
  // RNGH Android's shouldBeCancelledByActiveHandler treats a waiting ancestor's raw ACTIVE
  // state as ownership and cancels its child at activation. Simultaneity lets the child activate;
  // waitFor still keeps the sheet stationary until the child fails.
  const contentDragHandlers = useMemo(() => {
    if (!contentDragGesture) return { waitFor, simultaneousHandlers };
    return {
      waitFor: [...(waitFor ? [waitFor].flat() : []), contentDragGesture],
      simultaneousHandlers: [
        ...(simultaneousHandlers ? [simultaneousHandlers].flat() : []),
        contentDragGesture,
      ],
    };
  }, [contentDragGesture, waitFor, simultaneousHandlers]);
  const renderBackdrop = useCallback(
    (backdropProps: BottomSheetBackdropProps) => (
      <SheetBackdrop
        {...backdropProps}
        opacity={backdropOpacity}
        pressBehavior={enableDismissOnClose ? "dismiss" : "close"}
      />
    ),
    [backdropOpacity, enableDismissOnClose],
  );
  const modal = (
    <GorhomBottomSheetModal
      {...bottomSheetProps}
      {...(retainOnClose ? { name: modalName, onChange } : {})}
      ref={modalRef}
      enableDismissOnClose={enableDismissOnClose}
      stackBehavior={presentation}
      backdropComponent={backdropOpacity === undefined ? undefined : renderBackdrop}
      waitFor={contentDragHandlers.waitFor}
      simultaneousHandlers={contentDragHandlers.simultaneousHandlers}
    >
      <BottomSheetScope attachContentDrag={attachContentDrag}>
        {retainOnClose && <RetainedStackMembership name={modalName} parked={parked} />}
        {onClosed ? <SheetCloseSignal onClosed={onClosed} /> : null}
        {contextBridge ? contextBridge(children) : children}
      </BottomSheetScope>
    </GorhomBottomSheetModal>
  );

  return modal;
});

/** The same Gorhom queue restores lower sheets; the existing portal/body stays mounted. */
function RetainedStackMembership({ name, parked }: { name: string; parked: boolean }) {
  const owner = useBottomSheetModalInternal(true);
  useEffect(() => {
    if (parked) owner?.unmountSheet(name);
  }, [name, parked, owner]);
  return null;
}

/**
 * Reports a close animation that settles at the closed detent — the signal Gorhom only routes
 * through `onChange(-1)`, which it drops when the sheet's current index already reads -1.
 *
 * `animatedAnimationState.nextIndex` is -1 for the whole close animation and undefined once it
 * completes. The settled position then tells a real close from a spring back and an interruption.
 */
function SheetCloseSignal({ onClosed }: { onClosed: () => void }) {
  const { animatedAnimationState, animatedDetentsState, animatedPosition } =
    useBottomSheetInternal();
  const closing = useSharedValue(false);
  useAnimatedReaction(
    () => {
      const { nextIndex } = animatedAnimationState.get();
      if (nextIndex === -1) return -1;
      return nextIndex === undefined ? 0 : 1;
    },
    (phase, previousPhase) => {
      if (phase === -1) {
        closing.value = true;
        return;
      }
      if (phase === 1) {
        closing.value = false;
        return;
      }
      if (previousPhase !== -1 || !closing.value) return;
      closing.value = false;
      const closedPosition = animatedDetentsState.get().closedDetentPosition;
      if (closedPosition === undefined) return;
      if (Math.abs(animatedPosition.value - closedPosition) < 1) runOnJS(onClosed)();
    },
    [animatedAnimationState, animatedDetentsState, animatedPosition, onClosed],
  );
  return null;
}

export function useIsolatedBottomSheetVisibility({
  visible,
  isEnabled,
  onClose,
  onBack,
}: {
  visible: boolean;
  isEnabled?: boolean;
  onClose: () => void;
  /** Offered Android Back before it closes the sheet; returns true when it handled the press. */
  onBack?: () => boolean;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const tracker = useMemo(
    () =>
      createBottomSheetVisibilityTracker({
        onClose: () => onCloseRef.current(),
        backPress: systemBackPress,
        onBack: () => onBackRef.current?.() ?? false,
      }),
    [],
  );

  const setSheetRef = useCallback(
    (instance: IsolatedBottomSheetModalRef | null) => {
      tracker.attachController(instance as BottomSheetController | null);
    },
    [tracker],
  );

  const handleSheetChange = useCallback(
    (index: number) => tracker.handleSheetIndexChange(index),
    [tracker],
  );

  const handleSheetDismiss = useCallback(() => tracker.handleSheetDismiss(), [tracker]);

  useEffect(() => {
    tracker.syncDesired({ visible, isEnabled });
  }, [isEnabled, tracker, visible]);
  useDismissibleOverlay(visible && isEnabled !== false, onClose);

  // A native picker opened from a menu item backgrounds the app while the sheet is still
  // animating out. Gorhom can then finish the dismissal without ever calling `onDismiss`,
  // leaving a backdrop over the app that swallows the next taps. Re-apply the desired
  // visibility on every app-state transition (not just foreground), so a stale sheet is
  // closed for real whether or not the app makes a clean background-to-active round trip.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", () => tracker.resync());
    return () => subscription.remove();
  }, [tracker]);

  // Some interrupted dismissals deliver neither `onDismiss` nor `onChange(-1)`, so no
  // app-state change ever follows to trigger a resync. Re-assert the desired visibility
  // shortly after each change: a genuinely presented sheet ignores the extra present, and a
  // closed-but-still-mounted native layer gets dismissed. The delay clears the normal
  // animation window so this never races a real transition.
  useEffect(() => {
    if (isEnabled === false) return;
    const timeout = setTimeout(() => tracker.resync(), SHEET_RESYNC_WATCHDOG_MS);
    return () => clearTimeout(timeout);
  }, [isEnabled, tracker, visible]);

  // The sheet is portaled outside its owner's subtree, so it can outlive an unmount. Close
  // the native layer when the owner goes away instead of leaving a backdrop over the app.
  // Layout cleanup runs while the sheet ref is still attached. Passive cleanup runs
  // after ref detachment, when the tracker can no longer dismiss the portaled sheet.
  useLayoutEffect(() => () => tracker.dispose(), [tracker]);

  return {
    sheetRef: setSheetRef,
    handleSheetChange,
    handleSheetDismiss,
  };
}

export { SheetVisibleFrame, useBottomSheetSafeAreaPaddingStyle } from "./visible-frame";
export { hasPresentedSheetBackHandler } from "./back-press";
export { getBottomSheetVisibleContentHeight } from "./visible-frame-layout";
export { systemBackPress } from "./back-press";
export { SheetHostScope } from "./host-scope";
