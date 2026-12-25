import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";
import { lookup } from "node:dns/promises";
import type {
  App,
  IpcMain,
  IpcMainInvokeEvent,
  Session,
  WebContents,
  WebPreferences,
} from "electron";
import { createFrameProxy, type FrameProxy } from "./frame-proxy.js";
import {
  createIsolatedFrameStore,
  ISOLATED_FRAME_HOST_PREFIX,
  ISOLATED_FRAME_PARTITIONS,
  ISOLATED_FRAME_PREFIX,
  isAllowedFrameRequest,
  isRefusedFrameNavigation,
  PLUGIN_FRAME_NAVIGATION_BLOCKED,
  PLUGIN_FRAME_REFUSED,
  PLUGIN_FRAME_REQUEST_BLOCKED,
  type IsolatedFrameStore,
} from "./index.js";

export const ISOLATED_FRAME_CREATE_CHANNEL = "amble:isolated-frame:create";
export const ISOLATED_FRAME_RELEASE_CHANNEL = "amble:isolated-frame:release";

/** What the window gets for a registered document: where to load it, and in which session. */
export interface IsolatedFrameTicket {
  url: string;
  partition: string;
}

type GuestSession = Pick<
  Session,
  | "webRequest"
  | "resolveHost"
  | "setProxy"
  | "protocol"
  | "setPermissionRequestHandler"
  | "setPermissionCheckHandler"
  | "setDevicePermissionHandler"
  | "on"
>;

export interface IsolatedFrames {
  /** Frees the documents a window registered when it reloads or closes. */
  attach(contents: WebContents): void;
  /** Whether a `<webview>` the window is attaching is one of our frames, for a document it owns. */
  allowAttach(ownerId: number, params: Record<string, string>): boolean;
  /** Replaces everything about the web view the page asked for with what an isolated frame gets. */
  configureAttach(webPreferences: WebPreferences, params: Record<string, string>): void;
  /**
   * Creates the two sessions: one per network mode, each with its own tunnel proxy, permissions
   * refused, requests checked and the app scheme answering only frame addresses. Call once the
   * app is ready and before any window loads.
   */
  prepareSessions(fromPartition: (partition: string) => GuestSession): Promise<void>;
  /** Whether `contents` is a web view in one of the frame sessions. */
  isGuest(contents: WebContents): boolean;
  /**
   * Applies the WebRTC policy and navigation rules. Call from `web-contents-created`, so that it
   * is in force before the web view's first navigation: set afterwards, the first datagrams of an
   * early peer connection still leave.
   */
  configureGuest(contents: WebContents): void;
  dispose(): void;
}

const localSubnets = () =>
  Object.values(networkInterfaces()).flatMap((faces) =>
    (faces ?? []).flatMap((face) => (face.cidr ? [face.cidr] : [])),
  );

const resolveAll = async (host: string) =>
  (await lookup(host, { all: true, verbatim: true })).map((entry) => entry.address);

export function setupIsolatedFrames(input: {
  ipcMain: Pick<IpcMain, "handle">;
  app: Pick<App, "on">;
  appOrigin: string;
  warn: (message: string) => void;
  /** Absolute path of the compiled `guest-preload.js`. */
  guestPreloadPath: string;
  store?: IsolatedFrameStore;
}): IsolatedFrames {
  const store = input.store ?? createIsolatedFrameStore();
  const attached = new WeakSet<WebContents>();
  const guestSessions = new Map<unknown, "closed" | "network">();
  const proxies: FrameProxy[] = [];
  const credentials = new Map<number, string>();
  const networked = (url: string) => store.isNetworked(new URL(url).pathname);
  const partitionFor = (network: boolean) =>
    network ? ISOLATED_FRAME_PARTITIONS.network : ISOLATED_FRAME_PARTITIONS.closed;

  // Only the top frame of an app window that loaded the packaged app. A development server's page
  // has no content policy to work around, so it gets null and keeps using srcdoc.
  const owner = (event: IpcMainInvokeEvent): number | null => {
    const { sender, senderFrame } = event;
    if (!attached.has(sender) || !senderFrame || senderFrame !== sender.mainFrame) {
      throw new Error(`${PLUGIN_FRAME_REFUSED}: only an app window can open a preview frame`);
    }
    return senderFrame.url.startsWith(`${input.appOrigin}/`) ? sender.id : null;
  };

  input.ipcMain.handle(
    ISOLATED_FRAME_CREATE_CHANNEL,
    (event, html: unknown, options: unknown): IsolatedFrameTicket | null => {
      const id = owner(event);
      const network = (options as { network?: unknown } | undefined)?.network === true;
      if (id === null) return null;
      const path = store.create(id, html, network);
      const documentId = path.slice(ISOLATED_FRAME_PREFIX.length);
      return {
        url: `${input.appOrigin}${ISOLATED_FRAME_HOST_PREFIX}${documentId}`,
        partition: partitionFor(network),
      };
    },
  );
  input.ipcMain.handle(ISOLATED_FRAME_RELEASE_CHANNEL, (event, url: unknown) => {
    const id = owner(event);
    if (id !== null) store.release(id, url);
  });

  // The tunnel proxy asks the web view's session to sign in. Only ours answers, and only for our ports.
  input.app.on("login", (event, _contents, _request, authInfo, callback) => {
    const credential = authInfo.isProxy ? credentials.get(authInfo.port) : undefined;
    if (credential === undefined || authInfo.host !== "127.0.0.1") return;
    event.preventDefault();
    callback("frame", credential);
  });

  const parseSource = (src: string | undefined): { pathname: string } | null => {
    try {
      const url = new URL(src ?? "");
      if (`${url.protocol}//${url.host}` !== input.appOrigin) return null;
      if (url.search || url.hash) return null;
      return url.pathname.startsWith(ISOLATED_FRAME_HOST_PREFIX)
        ? { pathname: url.pathname }
        : null;
    } catch {
      return null;
    }
  };

  return {
    attach(contents) {
      attached.add(contents);
      const id = contents.id;
      // A reloaded or replaced app page no longer shows what it registered.
      contents.on("did-start-navigation", (_event, _url, isSameDocument, isMainFrame) => {
        if (isMainFrame && !isSameDocument) store.releaseOwner(id);
      });
      contents.once("destroyed", () => store.releaseOwner(id));
    },
    allowAttach(ownerId, params) {
      const source = parseSource(params.src);
      if (!source || store.ownerOf(source.pathname) !== ownerId) return false;
      return params.partition === partitionFor(store.isNetworked(source.pathname));
    },
    configureAttach(webPreferences, params) {
      for (const key of Object.keys(params)) {
        if (key !== "src" && key !== "partition") delete params[key];
      }
      Object.assign(webPreferences, {
        nodeIntegration: false,
        nodeIntegrationInSubFrames: false,
        nodeIntegrationInWorker: false,
        contextIsolation: true,
        sandbox: true,
        webSecurity: true,
        webviewTag: false,
        allowRunningInsecureContent: false,
        plugins: false,
        navigateOnDragDrop: false,
        spellcheck: false,
        preload: input.guestPreloadPath,
      });
      delete (webPreferences as { preloadURL?: string }).preloadURL;
    },
    async prepareSessions(fromPartition) {
      for (const [mode, partition] of Object.entries(ISOLATED_FRAME_PARTITIONS) as [
        "closed" | "network",
        string,
      ][]) {
        const session = fromPartition(partition);
        const credential = randomBytes(24).toString("hex");
        const proxy = createFrameProxy({
          allow: mode === "network",
          credential,
          resolve: resolveAll,
          localSubnets,
          warn: input.warn,
        });
        proxies.push(proxy);
        const port = await proxy.listen();
        credentials.set(port, credential);
        // Everything goes through the proxy, loopback and link-local addresses included: without
        // the second rule Chromium connects to those directly.
        await session.setProxy({
          mode: "fixed_servers",
          proxyRules: `http://127.0.0.1:${port}`,
          proxyBypassRules: "<-loopback>",
        });
        guestSessions.set(session, mode);

        session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
        session.setPermissionCheckHandler(() => false);
        session.setDevicePermissionHandler(() => false);
        session.on("will-download", (event: { preventDefault(): void }) => event.preventDefault());

        // The only addresses this session serves are frame documents and their host pages.
        session.protocol.handle(new URL(input.appOrigin).protocol.slice(0, -1), (request) => {
          const url = new URL(request.url);
          let pathname: string;
          try {
            pathname = decodeURIComponent(url.pathname);
          } catch {
            return new Response("", { status: 404 });
          }
          if (`${url.protocol}//${url.host}` !== input.appOrigin) {
            return new Response("", { status: 404 });
          }
          return (
            store.respondHost(pathname, input.appOrigin) ??
            store.respond(pathname) ??
            new Response("", { status: 404 })
          );
        });

        const resolve = async (host: string) =>
          (await session.resolveHost(host)).endpoints.map((endpoint) => endpoint.address);
        session.webRequest.onBeforeRequest(async (details, callback) => {
          const allowed = await isAllowedFrameRequest(details.url, {
            networked: mode === "network",
            appOrigin: input.appOrigin,
            resolve,
            localSubnets,
          });
          if (!allowed) input.warn(`[isolated-frame] ${PLUGIN_FRAME_REQUEST_BLOCKED}`);
          callback({ cancel: !allowed });
        });
      }
    },
    isGuest(contents) {
      return contents.getType() === "webview" && guestSessions.has(contents.session);
    },
    configureGuest(contents) {
      if (contents.getType() !== "webview" || !guestSessions.has(contents.session)) return;
      // Chromium takes this per web contents, for every frame in it. With the session's proxy it
      // stops all peer-to-peer traffic: UDP is refused outright, and TCP must go through the proxy.
      contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
      contents.on("will-attach-webview", (event) => event.preventDefault());
      contents.on("will-frame-navigate", (event) => {
        if (!isRefusedFrameNavigation(event, input.appOrigin, networked)) return;
        event.preventDefault();
        input.warn(`[isolated-frame] ${PLUGIN_FRAME_NAVIGATION_BLOCKED}`);
      });
    },
    dispose() {
      for (const proxy of proxies.splice(0)) proxy.close();
      credentials.clear();
    },
  };
}
