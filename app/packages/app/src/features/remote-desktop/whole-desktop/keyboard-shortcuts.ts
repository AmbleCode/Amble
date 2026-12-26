import { createChordMatcher, whenMatchesPlatform, type EffectiveKeybinding } from "@/keyboard";
import { registerFocusedShortcutHandler } from "@/keyboard/focused-shortcut-handler";

const DISCONNECT = "paseo/remote-desktop.disconnect";
const EXIT_FULLSCREEN = "paseo/remote-desktop.exit-fullscreen";

/** Capture local viewer actions before either remote input adapter sees them. */
export function attachDesktopShortcuts(
  element: HTMLElement,
  options: {
    bindings: readonly EffectiveKeybinding[];
    isMac: boolean;
    usesDesktopBindings: boolean;
    canAct: () => boolean;
    isCapturing: () => boolean;
    isFullscreen: () => boolean;
    disconnect: () => void;
    exitFullscreen: () => void;
  },
): () => void {
  const platform = { isMac: options.isMac, usesDesktopBindings: options.usesDesktopBindings };
  const fullscreenBindings = options.bindings.filter(
    (binding) =>
      (binding.actionId === DISCONNECT || binding.actionId === EXIT_FULLSCREEN) &&
      whenMatchesPlatform(binding.when, platform),
  );
  const windowedBindings = fullscreenBindings.filter(
    (binding) => binding.actionId !== EXIT_FULLSCREEN,
  );
  const matcher = createChordMatcher();
  let requested = false;
  const consumedKeys = new Set<string>();
  const reset = () => {
    matcher.reset();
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
    const result = matcher.keyDown(
      event,
      options.isFullscreen() ? fullscreenBindings : windowedBindings,
      options.isMac,
    );
    if (result.kind === "none") return false;
    const actionId = result.kind === "matched" ? result.binding.actionId : null;
    consume(event);
    consumedKeys.add(keyId(event));
    // Hidden gateway keyboards defer interpretation: consume matching input,
    // but never retain a partial action to complete when the viewer returns.
    const hasFocus = element.contains(document.activeElement);
    const fullscreenExit = options.isFullscreen() && actionId !== DISCONNECT;
    if (!options.canAct() || (!hasFocus && !fullscreenExit)) {
      matcher.reset();
      return true;
    }
    if (!actionId || event.repeat || requested) return true;
    const focused = document.activeElement;
    if (focused instanceof HTMLElement) focused.blur();
    if (actionId === DISCONNECT) {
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
