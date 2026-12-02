type FocusedShortcutHandler = (event: KeyboardEvent) => boolean;

const handlers = new WeakMap<Element, FocusedShortcutHandler>();

/** Let a focused feature try its shortcuts before the app's global bindings. */
export function registerFocusedShortcutHandler(
  element: HTMLElement,
  handle: FocusedShortcutHandler,
): () => void {
  const seen = new WeakSet<KeyboardEvent>();
  const handler: FocusedShortcutHandler = (event) => {
    if (seen.has(event)) return false;
    seen.add(event);
    return handle(event);
  };
  handlers.set(element, handler);
  // Standalone viewers also work without the app's global keyboard subscriber.
  element.addEventListener("keydown", handler, true);
  return () => {
    element.removeEventListener("keydown", handler, true);
    if (handlers.get(element) === handler) handlers.delete(element);
  };
}

export function dispatchFocusedShortcut(event: KeyboardEvent): boolean {
  for (const target of event.composedPath()) {
    if (!(target instanceof Element)) continue;
    const handler = handlers.get(target);
    if (handler) return handler(event);
  }
  return false;
}
