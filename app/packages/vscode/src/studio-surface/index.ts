import type * as vscode from "vscode";

/** The shell owns its client; the editor owns where the surface is docked. */
export interface StudioSurface {
  readonly webview: vscode.Webview;
  readonly visible: boolean;
  reveal(column?: vscode.ViewColumn, preserveFocus?: boolean): void;
  dispose(): void;
  onDidDispose(listener: () => void): vscode.Disposable;
  onDidChangeViewState(listener: () => void): vscode.Disposable;
}

/** A view can move between containers without replacing its renderer or client. */
export function createStudioViewSurface(view: vscode.WebviewView): StudioSurface {
  let disposed = false;
  const listeners = new Set<() => void>();
  const release = () => {
    if (disposed) return;
    disposed = true;
    registration.dispose();
    for (const listener of Array.from(listeners)) listener();
    listeners.clear();
  };
  const registration = view.onDidDispose(release);
  return {
    get webview() {
      return view.webview;
    },
    get visible() {
      return !disposed && view.visible;
    },
    reveal(_column, preserveFocus) {
      if (!disposed) view.show(preserveFocus);
    },
    onDidChangeViewState: (listener) => view.onDidChangeVisibility(listener),
    onDidDispose(listener) {
      listeners.add(listener);
      return {
        dispose: () => {
          listeners.delete(listener);
        },
      };
    },
    dispose: release,
  };
}
