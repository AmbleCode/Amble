import {
  resolveKeyboardShortcut,
  type ChordState,
  type ParsedShortcutBinding,
} from "@/keyboard/keyboard-shortcuts";
import { registerFocusedShortcutHandler } from "@/keyboard/focused-shortcut-handler";

/** Capture local viewer actions before either remote input adapter sees them. */
export function attachDesktopShortcuts(
  element: HTMLElement,
  options: {
    bindings: readonly ParsedShortcutBinding[];
    isMac: boolean;
    usesDesktopBindings: boolean;
    canAct: () => boolean;
    isCapturing: () => boolean;
    isFullscreen: () => boolean;
    disconnect: () => void;
    exitFullscreen: () => void;
  },
): () => void {
  const fullscreenBindings = options.bindings.filter(
    (binding) => binding.owner === "remote-desktop",
  );
  const windowedBindings = fullscreenBindings.filter(
    (binding) => binding.action !== "remote-desktop.exit-fullscreen",
  );
  let chord: ChordState = { candidateIndices: [], step: 0, timeoutId: null };
  let requested = false;
  const consumedKeys = new Set<string>();
  const resetChord = () => {
    if (chord.timeoutId !== null) clearTimeout(chord.timeoutId);
    chord = { candidateIndices: [], step: 0, timeoutId: null };
  };
  const reset = () => {
    resetChord();
    consumedKeys.clear();
  };
  const consume = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const keyId = (event: KeyboardEvent) => event.code || event.key;
  const down = (event: KeyboardEvent): boolean => {
    if (event.isComposing || options.isCapturing()) {
      reset();
      return false;
    }
    if (event.repeat && consumedKeys.has(keyId(event))) {
      consume(event);
      return true;
    }
    const result = resolveKeyboardShortcut({
      event,
      context: {
        owner: "remote-desktop",
        focusScope: "remote-desktop",
        commandCenterOpen: false,
        isMac: options.isMac,
        usesDesktopBindings: options.usesDesktopBindings,
      },
      chordState: chord,
      onChordReset: resetChord,
      bindings: options.isFullscreen() ? fullscreenBindings : windowedBindings,
    });
    chord = result.nextChordState;
    if (!result.match && !result.preventDefault) return false;
    consume(event);
    consumedKeys.add(keyId(event));
    // Hidden gateway keyboards defer interpretation: consume matching input,
    // but never retain a partial action to complete when the viewer returns.
    const hasFocus = element.contains(document.activeElement);
    const fullscreenExit =
      options.isFullscreen() && result.match?.action !== "remote-desktop.disconnect";
    if (!options.canAct() || (!hasFocus && !fullscreenExit)) {
      resetChord();
      return true;
    }
    if (!result.match || event.repeat || requested) return true;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) focused.blur();
    if (result.match.action === "remote-desktop.disconnect") {
      requested = true;
      options.disconnect();
    } else {
      options.exitFullscreen();
    }
    return true;
  };
  const up = (event: KeyboardEvent) => {
    if (consumedKeys.delete(keyId(event))) consume(event);
  };
  const unregister = registerFocusedShortcutHandler(element, down);
  element.addEventListener("keyup", up, true);
  element.addEventListener("blur", reset, true);
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", reset);
  document.addEventListener("fullscreenchange", reset);
  return () => {
    reset();
    unregister();
    element.removeEventListener("keyup", up, true);
    element.removeEventListener("blur", reset, true);
    window.removeEventListener("blur", reset);
    document.removeEventListener("visibilitychange", reset);
    document.removeEventListener("fullscreenchange", reset);
  };
}
