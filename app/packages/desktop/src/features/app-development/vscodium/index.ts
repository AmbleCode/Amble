import path from "node:path";
import {
  desktopHostDistribution,
  assertHostOperation,
} from "../../host-presence/mac-app-store/index.js";
import { rm } from "node:fs/promises";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  session,
  type IpcMainInvokeEvent,
  type WebContents,
} from "electron";
import {
  inspectFixedArtifact,
  prepareFixedArtifact,
} from "../../agent-tools/tool-runtime/index.js";
import { ideArtifact, ideReleaseVersion } from "./catalog.js";
import { IdeController } from "./controller.js";
import { createIdeHandler } from "./handlers.js";
import { createIdeRuntime } from "./runtime.js";
import { currentIdeViewOrigin, IDE_VIEW_PARTITION, IdeViewRuntime } from "./view.js";
import { createIdeViewHandler } from "./view-handlers.js";
import { RemoteIdeViews, type RemoteIdeViewDeps } from "./remote-view.js";
import { openPreviewChannel } from "../../mobile-viewer/client-preview/transport.js";
import { exchange } from "../../../daemon/encrypted-relay.js";
import { createRemoteIdeHost, setRemoteIdeHost } from "./remote-host.js";
import { isIdeNavigation } from "./window.js";

function registerRemoteIdeViewIpc(
  trusted: (event: IpcMainInvokeEvent) => boolean,
  connection: RemoteIdeViewDeps["connection"],
) {
  const views = new RemoteIdeViews({
    connection,
    ports: {
      openChannel: async (offer, signal) => (await openPreviewChannel(offer, signal)).channel,
      exchange: (channel, value) => exchange(channel as Parameters<typeof exchange>[0], value),
    },
  });
  ipcMain.handle("amble:extensions:vscodium:remote", (event, input: unknown) => {
    if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
    return views.handle(input);
  });
  return async () => {
    ipcMain.removeHandler("amble:extensions:vscodium:remote");
    await views.closeViewers();
  };
}

export function registerVscodiumIpc(
  trusted: (event: IpcMainInvokeEvent) => boolean,
  remoteConnection: RemoteIdeViewDeps["connection"],
) {
  // Viewing another computer's IDE needs no engine here, so every edition has it.
  const closeRemoteViews = registerRemoteIdeViewIpc(trusted, remoteConnection);
  if (desktopHostDistribution().edition === "mac-app-store-host") {
    ipcMain.handle("amble:extensions:vscodium", (event) => {
      if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
      assertHostOperation(desktopHostDistribution(), "external-ide");
    });
    ipcMain.handle("amble:extensions:vscodium:view", (event) => {
      if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
      assertHostOperation(desktopHostDistribution(), "external-ide");
    });
    return async () => {
      ipcMain.removeHandler("amble:extensions:vscodium");
      ipcMain.removeHandler("amble:extensions:vscodium:view");
      await closeRemoteViews();
    };
  }
  const artifact = ideArtifact(process.platform, process.arch);
  const destination = path.join(app.getPath("userData"), "extensions", "vscodium", "engine");
  const dataRoot = path.join(app.getPath("userData"), "extensions", "vscodium", "data");
  const inspect = () =>
    artifact
      ? inspectFixedArtifact({ destination, artifact })
      : Promise.resolve({ state: "missing" as const });
  let owner: BrowserWindow | null = null;
  const confirm = async (message: string, detail: string, button: string) => {
    if (!owner || owner.isDestroyed()) return false;
    const result = await dialog.showMessageBox(owner, {
      type: "question",
      message,
      detail,
      buttons: ["Cancel", button],
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    });
    return result.response === 1;
  };
  const runtime = createIdeRuntime(dataRoot);
  const controller = new IdeController({
    version: ideReleaseVersion(process.platform, process.arch),
    downloadBytes: artifact?.sizeBytes ?? null,
    inspect,
    prepare: async (signal, onProgress) => {
      if (!artifact) throw new Error("TOOL_RUNTIME_PLATFORM");
      const result = await prepareFixedArtifact({ destination, artifact, signal, onProgress });
      return result.executable;
    },
    confirmInstall: () =>
      confirm(
        "Download VSCodium IDE?",
        `Downloads ${Math.ceil((artifact?.sizeBytes ?? 0) / 1024 ** 2)} MB from VSCodium's official GitHub release. The IDE and extensions you install run with your local user access, including files outside a selected project. This does not grant remote Amble clients access.`,
        "Download IDE",
      ),
    chooseFolder: async () => {
      if (!owner || owner.isDestroyed()) return null;
      const result = await dialog.showOpenDialog(owner, {
        title: "Open a folder in VSCodium IDE",
        buttonLabel: "Open IDE",
        properties: ["openDirectory"],
        message: "Choose the local project to edit. The IDE runs on this computer.",
      });
      return result.canceled ? null : (result.filePaths[0] ?? null);
    },
    confirmRemove: () =>
      confirm(
        "Remove VSCodium IDE?",
        "Removes the downloaded IDE engine. Your projects, IDE settings and installed editor extensions are kept.",
        "Remove IDE",
      ),
    confirmStop: () =>
      confirm(
        "Close VSCodium IDE?",
        "Save your files first. Closing stops its terminals and editor extensions. Amble agents and app previews keep running.",
        "Close IDE",
      ),
    remove: async () => {
      if (!artifact) return;
      const target = path.resolve(
        destination,
        `${artifact.id}-${artifact.version}-${artifact.sha256}`,
      );
      if (path.dirname(target) !== path.resolve(destination))
        throw new Error("TOOL_RUNTIME_SOURCE");
      await rm(target, { recursive: true, force: true });
    },
    holdViewEngine: () => viewRuntime.holdIdle(),
    runtime: {
      open: (...args) => runtime.open(...args),
      stop: () => runtime.stop(),
    },
  });
  const handler = createIdeHandler(controller, trusted);
  let stopEmbeddedPage: () => Promise<void> = async () => {};
  ipcMain.handle("amble:extensions:vscodium", async (event, input: unknown) => {
    if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
    owner = BrowserWindow.fromWebContents(event.sender);
    // The standalone window and the page share data roots; never run both.
    if ((input as { action?: unknown } | null)?.action === "open") await stopEmbeddedPage();
    return handler(event, input);
  });
  // The embedded page gets its own persistent Amble session. It shares no cookies
  // or storage with browsing profiles; only clipboard access for editor copy/paste.
  const viewSession = session.fromPartition(IDE_VIEW_PARTITION);
  const viewPermissions = new Set(["clipboard-read", "clipboard-sanitized-write"]);
  viewSession.setPermissionRequestHandler((_contents, permission, callback) =>
    callback(viewPermissions.has(permission)),
  );
  viewSession.setPermissionCheckHandler((_contents, permission) => viewPermissions.has(permission));
  const viewRuntime = new IdeViewRuntime(
    dataRoot,
    IDE_VIEW_PARTITION,
    async ({ origin, token }) => {
      await viewSession.cookies.set({
        url: origin,
        name: "vscode-tkn",
        value: token,
        httpOnly: true,
        sameSite: "strict",
      });
    },
  );
  const viewHandler = createIdeViewHandler({ runtime: viewRuntime, inspect }, trusted);
  setRemoteIdeHost(
    createRemoteIdeHost({
      inspect,
      standaloneActive: () => controller.standaloneActive(),
      openRemote: (engineNode, folder) => viewRuntime.openRemote(engineNode, folder),
      cookieFor: (port) => viewRuntime.cookieFor(port),
      retainRemote: () => viewRuntime.retainRemote(),
    }),
  );
  stopEmbeddedPage = async () => {
    await viewRuntime.stop().catch(() => {});
  };
  ipcMain.handle("amble:extensions:vscodium:view", async (event, input: unknown) => {
    if (!trusted(event)) throw new Error("PREVIEW_IPC_DENIED");
    if ((input as { action?: unknown } | null)?.action === "open") {
      const released = await controller.stopForEmbeddedPage();
      if (!released) return { installed: true, running: false, code: "IDE_WINDOW_OPEN" };
    }
    return viewHandler(event, input);
  });
  return async () => {
    setRemoteIdeHost(null);
    await closeRemoteViews();
    ipcMain.removeHandler("amble:extensions:vscodium");
    ipcMain.removeHandler("amble:extensions:vscodium:view");
    await viewRuntime.stop().catch(() => {});
    await controller.close();
  };
}

/** Whether an attached webview belongs to the embedded IDE session. */
export function isIdeViewGuest(contents: WebContents): boolean {
  return contents.session === session.fromPartition(IDE_VIEW_PARTITION);
}

/** Applies the IDE guest's navigation boundary: only its authenticated origin. */
export function configureIdeViewGuest(contents: WebContents): void {
  const origin = currentIdeViewOrigin();
  if (!origin) {
    contents.close();
    return;
  }
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  const guard = (event: { url: string; preventDefault(): void }) => {
    if (!isIdeNavigation(event.url, origin)) event.preventDefault();
  };
  // Top-level navigation stays on the loopback origin. Subframes are left to the
  // workbench (extension webviews use their own vscode-webview origin).
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.on("will-attach-webview", (event) => event.preventDefault());
}

export { isAllowedIdeViewAttach } from "./view.js";
export { getRemoteIdeHost, type RemoteIdeHost } from "./remote-host.js";
