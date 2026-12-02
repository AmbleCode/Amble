import {
  STUDIO_CHANNEL,
  STUDIO_VERSION,
  isStudioRoute,
  parseStudioHostMessage,
  type StudioTheme,
} from "./protocol";

export interface StudioSnapshot {
  initialized: boolean;
  disposed: boolean;
  visible: boolean;
  theme: StudioTheme;
  route: string;
}
export interface StudioRuntimePorts {
  sessionId: string;
  postMessage(message: unknown): void;
  subscribeMessage(listener: (message: unknown) => void): () => void;
  /** Inject router.replace after ExpoRoot is ready; never mutate webview resource URLs. */
  navigate(route: string): void;
  /** Compose HostRuntime.setAppVisible AND retained-panel/media visibility owners. */
  setVisible(visible: boolean): void;
  /** Use the foundation appearance owner; preserve explicit Amble theme preferences. */
  setTheme(theme: StudioTheme): void;
  /** Dispose this tab's transports/listeners; do not stop agents or host processes. */
  disposeResources(): void;
}

export function createStudioRuntime(ports: StudioRuntimePorts) {
  let snapshot: StudioSnapshot = {
    initialized: false,
    disposed: false,
    visible: false,
    theme: "dark",
    route: "/open-project",
  };
  const listeners = new Set<() => void>();
  let unsubscribe: (() => void) | undefined;
  const publish = (patch: Partial<StudioSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  };
  const dispose = () => {
    if (snapshot.disposed) return;
    unsubscribe?.();
    // Mark retired before calling external owners to reject reentrant updates.
    publish({ disposed: true, visible: false });
    try {
      ports.setVisible(false);
    } finally {
      try {
        ports.disposeResources();
      } finally {
        listeners.clear();
      }
    }
  };
  unsubscribe = ports.subscribeMessage((raw) => {
    if (snapshot.disposed) return;
    const message = parseStudioHostMessage(raw, ports.sessionId);
    if (!message) return;
    if (message.kind === "dispose") {
      dispose();
      return;
    }
    if (message.kind === "initialize") {
      if (snapshot.initialized) return;
      ports.setTheme(message.theme);
      ports.setVisible(message.visible);
      ports.navigate(message.route);
      publish({
        initialized: true,
        theme: message.theme,
        visible: message.visible,
        route: message.route,
      });
      return;
    }
    if (!snapshot.initialized) return;
    switch (message.kind) {
      case "visibility":
        ports.setVisible(message.visible);
        publish({ visible: message.visible });
        break;
      case "theme":
        ports.setTheme(message.theme);
        publish({ theme: message.theme });
        break;
      case "navigate":
        ports.navigate(message.route);
        publish({ route: message.route });
        break;
    }
  });
  // The browser bootstrap already negotiated initialization before app scripts
  // load. Its subscription replays that state synchronously; do not restart the
  // host handshake when the presentation runtime attaches afterward.
  if (!snapshot.initialized) {
    ports.postMessage({
      channel: STUDIO_CHANNEL,
      version: STUDIO_VERSION,
      sessionId: ports.sessionId,
      kind: "ready",
    }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      if (snapshot.disposed) return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    recordRoute(route: string) {
      if (
        !snapshot.initialized ||
        snapshot.disposed ||
        !isStudioRoute(route) ||
        route === snapshot.route
      )
        return;
      publish({ route });
      ports.postMessage({
        channel: STUDIO_CHANNEL,
        version: STUDIO_VERSION,
        sessionId: ports.sessionId,
        kind: "route",
        route,
      }); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview API; not Window.postMessage.
    },
    dispose,
  };
}
export type StudioRuntime = ReturnType<typeof createStudioRuntime>;
