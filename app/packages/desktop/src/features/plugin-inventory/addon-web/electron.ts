import { ADDON_WEB_BUILT_IN } from "./index.js";
import type { Session, WebContents, WebPreferences } from "electron";
import {
  ADDON_WEB_ID,
  addonWebHost,
  addonWebIdForHost,
  type AddonWebProfiles,
} from "./capabilities.js";

/**
 * Web views for add-on interfaces that need their own top-level page (cross-origin isolation).
 *
 * The panel creates a `<webview>` that loads `paseo://addon-<name>/index.html` in a session of its
 * own that keeps its storage between runs. The page is served by `createAddonWebServer`, so only
 * files the installed add-on listed (size and SHA-256 checked) load, and its content policy allows
 * no network. Here the guest also gets: no Node, no popups, no navigation away, every request
 * outside its own origin cancelled, WebRTC off, and permissions refused except MIDI.
 *
 * Request filtering does not see WebRTC, so the session also sends everything to a proxy that
 * reaches nothing: with non-proxied UDP disabled, no connection leaves the computer either way.
 */

export const ADDON_WEB_RELAY_CHANNEL = "lyre:addon-web:message";
/** The largest message the relay carries in either direction. */
export const ADDON_WEB_RELAY_MAX_TEXT = 8 * 1024 * 1024;

const MIDI_PERMISSIONS = new Set(["midi", "midiSysex"]);

export const addonWebPartition = (addon: string) => `persist:amble-addon-${addon}`;

/** `.invalid` never resolves (RFC 2606). The bypass rule keeps loopback behind the proxy too. */
const NO_NETWORK_PROXY = {
  mode: "fixed_servers" as const,
  proxyRules: "http://proxy.invalid:9",
  proxyBypassRules: "<-loopback>",
};

type GuestSession = Pick<
  Session,
  | "setProxy"
  | "webRequest"
  | "protocol"
  | "setPermissionRequestHandler"
  | "setPermissionCheckHandler"
  | "setDevicePermissionHandler"
  | "on"
>;

export interface AddonWebGuests {
  /** Whether a `<webview>` the window is attaching is an isolated add-on's own page. */
  allowAttach(params: Record<string, string>): boolean;
  /** Replaces everything the page asked for with what an add-on guest gets. */
  configureAttach(webPreferences: WebPreferences, params: Record<string, string>): void;
  /** Gives the guest sessions of plugins their own settings; a session is made when its page first attaches. */
  prepareSessions(fromPartition: (partition: string) => GuestSession): void;
  isGuest(contents: WebContents): boolean;
  configureGuest(contents: WebContents): void;
}

/** The isolated add-on whose page `src` is, or null. Only the entry page, on its own origin. */
export function isolatedAddonForSource(scheme: string, src: string | undefined): string | null {
  let url: URL;
  try {
    url = new URL(src ?? "");
  } catch {
    return null;
  }
  if (url.protocol !== `${scheme}:` || url.search || url.hash || url.pathname !== "/index.html") {
    return null;
  }
  const id = addonWebIdForHost(url.host);
  // Built-in add-ons are frames in the app page; only plugins that declare `webApp` get a web view.
  if (id && ADDON_WEB_ID.test(id) && !Object.hasOwn(ADDON_WEB_BUILT_IN, id)) return id;
  return null;
}

export function setupAddonWebGuests(input: {
  scheme: string;
  respond: (url: URL) => Promise<Response> | null;
  /** What each plugin was approved for; consulted for every permission request. */
  profiles: () => AddonWebProfiles | null;
  warn: (message: string) => void;
  /** Absolute path of the compiled `guest-preload.js` next to this file. */
  guestPreloadPath: string;
}): AddonWebGuests {
  const sessions = new Map<unknown, string>();
  let fromPartition: ((partition: string) => GuestSession) | null = null;
  const prepared = new Set<string>();
  // A guest may only load from its own origin, so the check is by the plugin its session belongs to.
  const ownOrigin = (id: string) => `${input.scheme}://${addonWebHost(id)}`;
  const midiAllowed = (id: string) => input.profiles()?.cached(id)?.midi === true;

  function ensureSession(id: string): void {
    if (!fromPartition || prepared.has(id)) return;
    prepared.add(id);
    const guest = fromPartition(addonWebPartition(id));
    sessions.set(guest, id);
    const permitted = (permission: string) => MIDI_PERMISSIONS.has(permission) && midiAllowed(id);
    guest.setPermissionRequestHandler((_contents, permission, callback) =>
      callback(permitted(permission)),
    );
    guest.setPermissionCheckHandler((_contents, permission) => permitted(permission));
    guest.setDevicePermissionHandler(() => false);
    guest.on("will-download", (event: { preventDefault(): void }) => event.preventDefault());
    // Attaching cannot wait, so the page does: nothing is served until the proxy is in place.
    const offline = guest.setProxy(NO_NETWORK_PROXY).then(
      () => true,
      () => {
        input.warn("[addon-web] a guest was not loaded: its network could not be closed");
        return false;
      },
    );
    guest.protocol.handle(input.scheme, async (request) => {
      const page = (await offline) ? await input.respond(new URL(request.url)) : null;
      return page ?? new Response("Not found", { status: 404 });
    });
    guest.webRequest.onBeforeRequest((details, callback) => {
      let allowed = false;
      try {
        const url = new URL(details.url);
        allowed =
          url.protocol === "data:" ||
          url.protocol === "blob:" ||
          `${url.protocol}//${url.host}` === ownOrigin(id);
      } catch {
        allowed = false;
      }
      if (!allowed) input.warn("[addon-web] a guest request outside its own origin was blocked");
      callback({ cancel: !allowed });
    });
  }

  return {
    allowAttach(params) {
      const addon = isolatedAddonForSource(input.scheme, params.src);
      if (addon === null || params.partition !== addonWebPartition(addon)) return false;
      ensureSession(addon);
      return true;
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
    prepareSessions(provider) {
      fromPartition = provider;
    },
    isGuest(contents) {
      return contents.getType() === "webview" && sessions.has(contents.session);
    },
    configureGuest(contents) {
      if (contents.getType() !== "webview" || !sessions.has(contents.session)) return;
      contents.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
      contents.setWindowOpenHandler(() => ({ action: "deny" }));
      contents.on("will-attach-webview", (event) => event.preventDefault());
      contents.on("will-navigate", (event) => {
        try {
          const url = new URL(event.url);
          const id = sessions.get(contents.session);
          if (id && `${url.protocol}//${url.host}` === ownOrigin(id)) return;
        } catch {
          // Not an address: refused below.
        }
        event.preventDefault();
      });
    },
  };
}
