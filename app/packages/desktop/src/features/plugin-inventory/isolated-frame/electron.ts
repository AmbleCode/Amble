import type { IpcMain, IpcMainInvokeEvent, WebContents } from "electron";
import {
  createIsolatedFrameStore,
  isIsolatedFrameNavigation,
  PLUGIN_FRAME_NAVIGATION_BLOCKED,
  PLUGIN_FRAME_REFUSED,
  type IsolatedFrameStore,
} from "./index.js";

export const ISOLATED_FRAME_CREATE_CHANNEL = "lyre:isolated-frame:create";
export const ISOLATED_FRAME_RELEASE_CHANNEL = "lyre:isolated-frame:release";

export interface IsolatedFrames {
  respond: IsolatedFrameStore["respond"];
  /** Blocks navigations out of the window's isolated frames, and frees its documents. */
  attach(contents: WebContents): void;
}

export function setupIsolatedFrames(input: {
  ipcMain: Pick<IpcMain, "handle">;
  appOrigin: string;
  warn: (message: string) => void;
  store?: IsolatedFrameStore;
}): IsolatedFrames {
  const store = input.store ?? createIsolatedFrameStore();
  const attached = new WeakSet<WebContents>();

  // Only the top frame of an app window that loaded the packaged app. A development server's page
  // has no content policy to work around, so it gets null and keeps using srcdoc.
  const owner = (event: IpcMainInvokeEvent): number | null => {
    const { sender, senderFrame } = event;
    if (!attached.has(sender) || !senderFrame || senderFrame !== sender.mainFrame) {
      throw new Error(`${PLUGIN_FRAME_REFUSED}: only an app window can open a preview frame`);
    }
    return senderFrame.url.startsWith(`${input.appOrigin}/`) ? sender.id : null;
  };

  input.ipcMain.handle(ISOLATED_FRAME_CREATE_CHANNEL, (event, html: unknown) => {
    const id = owner(event);
    return id === null ? null : `${input.appOrigin}${store.create(id, html)}`;
  });
  input.ipcMain.handle(ISOLATED_FRAME_RELEASE_CHANNEL, (event, url: unknown) => {
    const id = owner(event);
    if (id !== null) store.release(id, url);
  });

  return {
    respond: (pathname) => store.respond(pathname),
    attach(contents) {
      attached.add(contents);
      const id = contents.id;
      contents.on("will-frame-navigate", (event) => {
        if (!isIsolatedFrameNavigation(event, input.appOrigin)) return;
        event.preventDefault();
        input.warn(`[isolated-frame] ${PLUGIN_FRAME_NAVIGATION_BLOCKED}`);
      });
      // A reloaded or replaced app page no longer frames what it registered.
      contents.on("did-start-navigation", (_event, _url, isSameDocument, isMainFrame) => {
        if (isMainFrame && !isSameDocument) store.releaseOwner(id);
      });
      contents.once("destroyed", () => store.releaseOwner(id));
    },
  };
}
