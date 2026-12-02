export interface DesktopKeyboardLock {
  lock(): Promise<void>;
  unlock(): void;
}

export function desktopKeyboardLock(): DesktopKeyboardLock | undefined {
  const keyboard = (navigator as Navigator & { keyboard?: DesktopKeyboardLock }).keyboard;
  return typeof keyboard?.lock === "function" && typeof keyboard.unlock === "function"
    ? keyboard
    : undefined;
}

/** The viewer owns this listener lifetime, independent of capture and transport. */
export function attachDesktopKeyboardCapture(
  element: HTMLElement,
  keyboard: DesktopKeyboardLock,
  canCapture: () => boolean,
  onDenied: () => void,
  onCaptured: () => void = () => {},
) {
  let disposed = false;
  let pending = false;
  let locked = false;
  let revision = 0;
  const eligible = () =>
    !disposed &&
    canCapture() &&
    document.fullscreenElement === element &&
    !document.hidden &&
    document.hasFocus() &&
    element.contains(document.activeElement);
  const unlock = () => {
    revision++;
    if (locked || pending) keyboard.unlock();
    locked = false;
  };
  const update = () => {
    if (!eligible()) {
      unlock();
      return;
    }
    if (pending || locked) return;
    pending = true;
    const request = ++revision;
    void Promise.resolve()
      .then(() => {
        if (!eligible() || request !== revision) return false;
        return keyboard.lock().then(() => true);
      })
      .then((acquired) => {
        pending = false;
        if (!acquired) {
          update();
          return false;
        }
        if (request !== revision || !eligible()) {
          keyboard.unlock();
          update();
        } else {
          locked = true;
          onCaptured();
        }
        return locked;
      })
      .catch(() => {
        pending = false;
        if (!disposed && request !== revision) {
          update();
          return;
        }
        if (!disposed && request === revision && eligible()) onDenied();
      });
  };
  // focusout fires before activeElement changes; a newer update invalidates old requests.
  const focusOut = () => {
    unlock();
    queueMicrotask(update);
  };
  element.addEventListener("focusin", update);
  element.addEventListener("focusout", focusOut);
  document.addEventListener("fullscreenchange", update);
  document.addEventListener("visibilitychange", update);
  window.addEventListener("blur", unlock);
  window.addEventListener("focus", update);
  update();
  const detach = () => {
    disposed = true;
    unlock();
    element.removeEventListener("focusin", update);
    element.removeEventListener("focusout", focusOut);
    document.removeEventListener("fullscreenchange", update);
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("blur", unlock);
    window.removeEventListener("focus", update);
  };
  return { update, detach };
}
