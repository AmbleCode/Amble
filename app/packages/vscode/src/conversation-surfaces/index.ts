import { randomBytes } from "node:crypto";
import type * as vscode from "vscode";
import { parseViewMessage, type ViewAction, type ViewUpdate } from "../view";

interface Surface {
  webview: vscode.Webview;
  onDidDispose(listener: () => void): vscode.Disposable;
}
/** Share agent state, keeping send acknowledgements and drafts with their originating renderer. */
export function createConversationSurfaces(deps: {
  html(webview: vscode.Webview): string;
  state(): ViewUpdate;
  handle(action: ViewAction): Promise<void>;
}) {
  const surfaces = new Set<Surface>();
  const pending = new Map<string, { surface: Surface; requestId: string }>();
  const registrations = new Map<Surface, vscode.Disposable[]>();
  const post = (surface: Surface, update: ViewUpdate) => {
    // VS Code's single-argument API, not a DOM window.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    void surface.webview.postMessage(update);
  };
  const release = (surface: Surface) => {
    surfaces.delete(surface);
    for (const [id, request] of pending) if (request.surface === surface) pending.delete(id);
    for (const registration of registrations.get(surface) ?? []) registration.dispose();
    registrations.delete(surface);
  };
  return {
    attach(surface: Surface) {
      release(surface);
      surfaces.add(surface);
      registrations.set(surface, [
        surface.webview.onDidReceiveMessage((raw: unknown) => {
          const action = parseViewMessage(raw);
          if (!action) return;
          if (action.type === "send") {
            const requestId = randomBytes(24).toString("base64url");
            pending.set(requestId, { surface, requestId: action.requestId });
            void deps.handle({ ...action, requestId });
          } else void deps.handle(action);
        }),
        surface.onDidDispose(() => release(surface)),
      ]);
      surface.webview.html = deps.html(surface.webview);
      post(surface, deps.state());
    },
    publish(update: ViewUpdate) {
      if (update.type === "sendResult") {
        const request = pending.get(update.requestId);
        pending.delete(update.requestId);
        if (request && surfaces.has(request.surface))
          post(request.surface, { ...update, requestId: request.requestId });
        return;
      }
      for (const surface of Array.from(surfaces)) post(surface, update);
    },
    dispose() {
      for (const surface of Array.from(surfaces)) release(surface);
    },
  };
}
