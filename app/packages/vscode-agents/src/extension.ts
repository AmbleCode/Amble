import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import { requireAmbleApi } from "./api";
import { createAgentSurface, editorKey } from "./surface";
import { createAgentsHtml } from "./html";

const live = new Set<ReturnType<typeof createAgentSurface>>();
export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const owner = vscode.extensions.getExtension("lyrestudio.amble-studio");
  let api: ReturnType<typeof requireAmbleApi>;
  try {
    api = requireAmbleApi(await owner?.activate());
  } catch {
    await vscode.commands.executeCommand("setContext", "amble.agents.compatibleActive", false);
    for (const id of ["amble.agents.panel", "amble.agents.explorer"])
      context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(id, {
          resolveWebviewView: (view) => {
            view.webview.options = { enableScripts: false };
            view.webview.html =
              '<!doctype html><html lang="en"><head><meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;"></head><body><h1>Amble update required</h1><p>Install compatible Amble and Amble Agents extensions, then reload this window. Your saved connections remain owned by Studio.</p><p>AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED</p></body></html>';
          },
        }),
      );
    void vscode.window.showErrorMessage(
      "Update Amble and Amble Agents together (AMBLE_AGENTS_STUDIO_UPDATE_REQUIRED).",
    );
    return;
  }
  const releaseExplorer = api.registerAgentExplorer(async () => {
    await vscode.commands.executeCommand("amble.agents.explorer.focus");
  });
  await vscode.commands.executeCommand("setContext", "amble.agents.compatibleActive", true);
  context.subscriptions.push({
    dispose: () => {
      try {
        releaseExplorer();
      } catch {
        /* Still restore legacy command visibility. */
      }
      void vscode.commands.executeCommand("setContext", "amble.agents.compatibleActive", false);
    },
  });
  const editors = new Map<string, vscode.WebviewPanel>();
  const views = new Map<string, ReturnType<typeof createAgentSurface>>();
  const fail = () => {
    void vscode.window.showErrorMessage(
      "The Amble action could not complete. Check connection and workspace trust (AMBLE_AGENTS_ACTION_FAILED).",
    );
  };
  const attach = (
    surface: vscode.WebviewPanel | vscode.WebviewView,
    pinned?: { scopeKey: string; agentId: string },
  ) => {
    const media = vscode.Uri.joinPath(context.extensionUri, "media");
    surface.webview.options = { enableScripts: true, localResourceRoots: [media] };
    surface.webview.html = createAgentsHtml({
      nonce: randomBytes(24).toString("base64url"),
      cspSource: surface.webview.cspSource,
      scriptUri: surface.webview.asWebviewUri(vscode.Uri.joinPath(media, "view.js")).toString(),
      styleUri: surface.webview.asWebviewUri(vscode.Uri.joinPath(media, "view.css")).toString(),
    });
    const owned = createAgentSurface({
      api,
      pinned,
      post: (update) => {
        // eslint-disable-next-line unicorn/require-post-message-target-origin -- VS Code Webview.postMessage has no targetOrigin argument.
        void surface.webview.postMessage(update);
      },
      openEditor,
    });
    live.add(owned);
    const receive = surface.webview.onDidReceiveMessage((raw) => {
      void owned.receive(raw).catch(fail);
    });
    const visibility =
      "onDidChangeViewState" in surface
        ? surface.onDidChangeViewState((event) => owned.setVisible(event.webviewPanel.visible))
        : surface.onDidChangeVisibility(() => owned.setVisible(surface.visible));
    surface.onDidDispose(() => {
      for (const subscription of [receive, visibility]) {
        try {
          subscription.dispose();
        } catch {
          /* Retire the session even when a listener fails. */
        }
      }
      live.delete(owned);
      void owned.dispose();
    });
    return owned;
  };
  const openEditor = (scopeKey?: string, agentId?: string, name = "Amble Agents") => {
    const key =
      scopeKey && agentId ? editorKey(scopeKey, agentId) : randomBytes(16).toString("hex");
    const existing = editors.get(key);
    if (existing) {
      existing.reveal(vscode.ViewColumn.Beside);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "amble.agents.editor",
      name,
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    editors.set(key, panel);
    attach(panel, scopeKey && agentId ? { scopeKey, agentId } : undefined);
    panel.onDidDispose(() => editors.delete(key));
  };
  for (const id of ["amble.agents.panel", "amble.agents.explorer"]) {
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider(
        id,
        {
          resolveWebviewView: (view) => {
            const owned = attach(view);
            views.set(id, owned);
            view.onDidDispose(() => {
              if (views.get(id) === owned) views.delete(id);
            });
          },
        },
        { webviewOptions: { retainContextWhenHidden: true } },
      ),
    );
  }
  const command = (id: string, fn: () => unknown) =>
    context.subscriptions.push(
      vscode.commands.registerCommand(id, async () => {
        try {
          await fn();
        } catch {
          fail();
        }
      }),
    );
  const open = () => vscode.commands.executeCommand("amble.agents.panel.focus");
  command("amble.agents.open", open);
  command("amble.agents.openExplorer", () =>
    vscode.commands.executeCommand("amble.agents.explorer.focus"),
  );
  command("amble.agents.openEditor", () => openEditor());
  command("amble.agents.connect", () => api.connection.choose());
  command("amble.agents.disconnect", () => api.connection.disconnect());
  command("amble.agents.refresh", () =>
    Promise.all([...live].map((surface) => surface.action({ type: "refresh" }))),
  );
  command("amble.agents.orchestration", async () => {
    await open();
    await views.get("amble.agents.panel")?.action({ type: "loadOrchestration" });
  });
  command("amble.agents.studio", () => api.open("studio"));
  command("amble.agents.desktop", () => api.open("remoteDesktop"));
  context.subscriptions.push({
    dispose: () => {
      for (const panel of editors.values()) {
        try {
          panel.dispose();
        } catch {
          /* Continue sibling cleanup. */
        }
      }
      void deactivate();
    },
  });
}
export async function deactivate(): Promise<void> {
  const owned = [...live];
  live.clear();
  await Promise.allSettled(owned.map((surface) => surface.dispose()));
}
