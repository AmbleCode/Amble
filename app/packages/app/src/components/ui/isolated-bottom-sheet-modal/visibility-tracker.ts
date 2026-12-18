// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export interface BottomSheetController {
  present(): void;
  dismiss(): void;
}

export interface BottomSheetVisibilityInput {
  visible: boolean;
  isEnabled?: boolean;
}

/**
 * The system Back press, as the tracker needs it.
 *
 * A sheet is presented through `@gorhom/portal`, which renders it into the app's own view tree
 * rather than a native modal window, so Android delivers Back to the navigator underneath it
 * unless something on top claims the press first.
 *
 * `subscribe` registers a listener and returns its removal. The listener returns `true` when it
 * claims the press. Listeners are offered the press newest-first, so a tracker holds its
 * subscription only while its sheet is on screen, and a stacked sheet answers before the one
 * below it.
 */
export interface BackPressSource {
  subscribe(onBack: () => boolean): () => void;
}

export interface BottomSheetVisibilityTracker {
  attachController(controller: BottomSheetController | null): void;
  syncDesired(input: BottomSheetVisibilityInput): void;
  /**
   * Re-apply the last desired visibility. Call when the app returns to the foreground,
   * because a native presenter (image/file picker) can background the app mid-dismiss and
   * leave the modal mounted with no `onDismiss`; a stale backdrop then eats every tap.
   */
  resync(): void;
  /**
   * Force the native modal closed and stop answering lifecycle callbacks. Call once when the
   * owning component unmounts, so a sheet portaled out of the subtree cannot outlive it.
   */
  dispose(): void;
  /** Whether a native close should also close the controlled React state. */
  handleSheetIndexChange(index: number): boolean;
  handleSheetDismiss(): void;
}

type BottomSheetPhase = "closed" | "presenting" | "presented" | "dismissing";

export function createBottomSheetVisibilityTracker(opts: {
  onClose: () => void;
  backPress?: BackPressSource;
  /**
   * Offered the Back press before the sheet takes it as a close. Returns true when it handled
   * the press itself, such as stepping back a page inside the sheet.
   */
  onBack?: () => boolean;
}): BottomSheetVisibilityTracker {
  let controller: BottomSheetController | null = null;
  let visible = false;
  let isEnabled: boolean | undefined;
  let phase: BottomSheetPhase = "closed";
  let dismissInFlight = false;
  let hasNotifiedClose = false;
  let reopenAfterDismiss = false;
  // Gorhom's dismiss() while the modal is still INITIAL marks it DISMISSING without a
  // mounted sheet to close. A later present() then mounts a portal that refuses to render.
  // Keep recovery dismissals for a presentation whose native dismissal was interrupted.
  let hasUnconfirmedPresentation = false;
  let disposed = false;
  let releaseBackPress: (() => void) | null = null;

  function syncBackPress(): void {
    const wantsBackPress = !disposed && phase === "presented" && controller !== null;
    if (wantsBackPress === (releaseBackPress !== null)) return;
    if (!wantsBackPress) {
      releaseBackPress?.();
      releaseBackPress = null;
      return;
    }
    releaseBackPress =
      opts.backPress?.subscribe(() => {
        if (opts.onBack?.()) return true;
        dismiss();
        return true;
      }) ?? null;
  }

  function setPhase(next: BottomSheetPhase): void {
    phase = next;
    syncBackPress();
  }

  function present(): void {
    if (!controller || phase !== "closed") return;
    hasNotifiedClose = false;
    hasUnconfirmedPresentation = true;
    setPhase("presenting");
    controller.present();
  }

  function dismiss(): void {
    if (!controller || phase === "closed" || phase === "dismissing") return;
    setPhase("dismissing");
    dismissInFlight = true;
    controller.dismiss();
  }

  // Closes a sheet with an unconfirmed presentation regardless of the tracker's phase. An
  // interrupted dismissal can leave the native modal up while the phase reads "closed".
  // Never call Gorhom dismiss() before the first presentation or after onDismiss: in INITIAL
  // state it permanently marks an unmounted modal DISMISSING.
  function forceDismiss(): void {
    if (!controller || !hasUnconfirmedPresentation) return;
    setPhase("closed");
    dismissInFlight = false;
    hasNotifiedClose = false;
    controller.dismiss();
  }

  function notifyClose(): void {
    if (hasNotifiedClose || disposed) return;
    hasNotifiedClose = true;
    opts.onClose();
  }

  return {
    attachController(next) {
      controller = next;
      syncBackPress();
      if (next && !disposed && visible && isEnabled !== false) {
        present();
      }
    },
    syncDesired(next) {
      if (disposed) return;
      const wasVisible = visible;
      visible = next.visible;
      isEnabled = next.isEnabled;
      if (!visible) reopenAfterDismiss = false;
      if (isEnabled === false) {
        // The owner left the presentation form factor (a breakpoint change unmounts the
        // compact body). Do not present, but tear down anything still up so its backdrop
        // cannot keep swallowing touches on the way out.
        if (phase !== "closed") forceDismiss();
        // With the body already unmounted no native callback can follow. Forget the old
        // presentation, so returning to this form factor presents the sheet again.
        if (!controller) {
          setPhase("closed");
          dismissInFlight = false;
          hasUnconfirmedPresentation = false;
          hasNotifiedClose = false;
          reopenAfterDismiss = false;
        }
        return;
      }
      if (visible) {
        // A new open can arrive before Gorhom finishes the previous dismiss. Wait for its
        // callback, then present again; presenting into the outgoing modal is ignored.
        if (!wasVisible && phase === "dismissing") {
          reopenAfterDismiss = true;
          return;
        }
        present();
        return;
      }
      if (phase === "dismissing") {
        // A repeated hidden sync can arrive during a host reconnect or a parent rerender.
        // Keep the pending native dismissal until its callback; otherwise a new open tries
        // to present into the old modal before Gorhom has finished closing it.
        if (dismissInFlight) return;
        setPhase("closed");
        hasNotifiedClose = false;
        return;
      }
      dismiss();
    },
    resync() {
      if (disposed || !controller) return;
      if (isEnabled === false) {
        if (phase !== "closed") forceDismiss();
        return;
      }
      if (visible) {
        present();
        return;
      }
      // Force the close rather than trusting the phase when a presentation has not yet
      // received onDismiss. An interrupted dismissal can leave a native layer mounted even
      // though the tracker believes it is closed.
      forceDismiss();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      syncBackPress();
      forceDismiss();
    },
    handleSheetIndexChange(index) {
      if (disposed) return false;
      if (index !== -1) {
        // An open detent means the sheet is on screen, whatever the tracker last heard. An
        // interrupted open can report -1 first, and an owner that hid the sheet in that window
        // already moved the tracker to closed.
        setPhase("presented");
        // A dismiss sent before the sheet measured its layout is dropped, and the sheet still
        // finishes opening. The owner wants it hidden, so it goes again.
        if (!visible && isEnabled !== false) {
          dismiss();
        }
        return false;
      }
      const shouldClose =
        phase === "presented" && visible && !dismissInFlight && !reopenAfterDismiss;
      if (phase === "presenting" || phase === "presented") {
        setPhase("dismissing");
      }
      return shouldClose;
    },
    handleSheetDismiss() {
      // Portal teardown must not close the owner's desired state.
      if (!controller) return;
      dismissInFlight = false;
      hasUnconfirmedPresentation = false;
      if (disposed) {
        setPhase("closed");
        return;
      }
      if (visible && reopenAfterDismiss) {
        reopenAfterDismiss = false;
        setPhase("closed");
        present();
        return;
      }
      if (visible) {
        setPhase("dismissing");
        notifyClose();
        return;
      }
      setPhase("closed");
      hasNotifiedClose = false;
    },
  };
}
