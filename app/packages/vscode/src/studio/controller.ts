import {
  STUDIO_CHANNEL,
  STUDIO_VERSION,
  isStudioRoute,
  parseStudioClientMessage,
  type StudioTheme,
  type StudioHostMessage,
} from "./contracts";
import type { StudioBootTransportIdentity } from "../../../app/src/features/app-development/vscode-studio";

export interface StudioControllerPorts {
  sessionId: string;
  postMessage(message: StudioHostMessage): void;
  /** Read/write route only; connection secrets and grants remain with their owner. */
  saveRoute(route: string): void;
  disposeResources(): void;
  requestConnection(): void;
}
export function createStudioController(
  ports: StudioControllerPorts,
  initial: {
    route?: string;
    visible: boolean;
    theme: StudioTheme;
    transport?: StudioBootTransportIdentity;
  },
) {
  let disposed = false;
  let ready = false;
  let route = isStudioRoute(initial.route) ? initial.route : "/open-project";
  let visible = initial.visible;
  let theme = initial.theme;
  let transport = initial.transport;
  const send = (message: Omit<StudioHostMessage, "channel" | "version" | "sessionId">) => {
    if (disposed) return;
    ports.postMessage({
      ...message,
      channel: STUDIO_CHANNEL,
      version: STUDIO_VERSION,
      sessionId: ports.sessionId,
    } as StudioHostMessage); // oxlint-disable-line unicorn/require-post-message-target-origin -- Injected VS Code webview port; not Window.postMessage.
  };
  return {
    receive(raw: unknown): boolean {
      if (disposed) return false;
      const message = parseStudioClientMessage(raw, ports.sessionId);
      if (!message) return false;
      if (message.kind === "ready") {
        ready = true;
        send({
          kind: "initialize",
          route,
          visible,
          theme,
          ...(transport ? { transport } : {}),
        } as StudioHostMessage);
      } else if (message.kind === "connect" && ready) ports.requestConnection();
      else if (message.kind === "route" && ready) {
        route = message.route;
        ports.saveRoute(route);
      }
      return true;
    },
    setVisible(next: boolean) {
      visible = next;
      if (ready) send({ kind: "visibility", visible } as StudioHostMessage);
    },
    setTheme(next: StudioTheme) {
      theme = next;
      if (ready) send({ kind: "theme", theme } as StudioHostMessage);
    },
    navigate(next: string) {
      if (disposed || !isStudioRoute(next)) return false;
      route = next;
      if (ready) send({ kind: "navigate", route } as StudioHostMessage);
      return true;
    },
    setConnection(next: StudioBootTransportIdentity | null) {
      if (disposed) return;
      transport = next ?? undefined;
      if (ready) send({ kind: "connection", transport: next } as StudioHostMessage);
    },
    /** Freeze retained presentation after a successful checkpoint until the replacement boot. */
    beginReload() {
      ready = false;
    },
    cancelReload() {
      if (!disposed) ready = true;
    },
    dispose() {
      if (disposed) return;
      send({ kind: "dispose" });
      disposed = true;
      ports.disposeResources();
    },
  };
}
