import type { Session, WebContents, WebPreferences } from "electron";
import { ADDON_WEB_SERVED } from "./index.js";

/**
 * Web views for add-on interfaces that need their own top-level page (cross-origin isolation).
 *
 * The panel creates a `<webview>` that loads `paseo://addon-<name>/index.html` in a session of its
 * own that keeps its storage between runs. The page is served by `createAddonWebServer`, so only
 * files the installed add-on listed (size and SHA-256 checked) load, and its content policy allows
 * no network. Here the guest also gets: no Node, no popups, no navigation away, every request
 * outside its own origin cancelled, WebRTC off, and permissions refused except MIDI.
 */

export const ADDON_WEB_RELAY_CHANNEL = "lyre:addon-web:message";
/** The largest message the relay carries in either direction. */
export const ADDON_WEB_RELAY_MAX_TEXT = 8 * 1024 * 1024;

const ALLOWED_PERMISSIONS = new Set(["midi", "midiSysex"]);

export const addonWebPartition = (addon: string) => `persist:amble-addon-${addon}`;

type GuestSession = Pick<
  Session,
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
  for (const [id, profile] of Object.entries(ADDON_WEB_SERVED)) {
    if (profile.isolated && profile.host === url.host) return id;
  }
  return null;
}

export function setupAddonWebGuests(input: {
  scheme: string;
  respond: (url: URL) => Promise<Response> | null;
  warn: (message: string) => void;
  /** Absolute path of the compiled `guest-preload.js` next to this file. */
  guestPreloadPath: string;
}): AddonWebGuests {
  const sessions = new Set<unknown>();
  const isolated = () => Object.entries(ADDON_WEB_SERVED).filter(([, profile]) => profile.isolated);
  const ownOrigins = new Set(isolated().map(([, profile]) => `${input.scheme}://${profile.host}`));

  return {
    allowAttach(params) {
      const addon = isolatedAddonForSource(input.scheme, params.src);
      return addon !== null && params.partition === addonWebPartition(addon);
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
    prepareSessions(fromPartition) {
      for (const [id] of isolated()) {
        const guest = fromPartition(addonWebPartition(id));
        sessions.add(guest);
        guest.setPermissionRequestHandler((_contents, permission, callback) =>
          callback(ALLOWED_PERMISSIONS.has(permission)),
        );
        guest.setPermissionCheckHandler((_contents, permission) =>
          ALLOWED_PERMISSIONS.has(permission),
        );
        guest.setDevicePermissionHandler(() => false);
        guest.on("will-download", (event: { preventDefault(): void }) => event.preventDefault());
        guest.protocol.handle(input.scheme, (request) => {
          const page = input.respond(new URL(request.url));
          return page ?? new Response("Not found", { status: 404 });
        });
        guest.webRequest.onBeforeRequest((details, callback) => {
          let allowed = false;
          try {
            const url = new URL(details.url);
            allowed =
              url.protocol === "data:" ||
              url.protocol === "blob:" ||
              ownOrigins.has(`${url.protocol}//${url.host}`);
          } catch {
            allowed = false;
          }
          if (!allowed)
            input.warn("[addon-web] a guest request outside its own origin was blocked");
          callback({ cancel: !allowed });
        });
      }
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
          if (ownOrigins.has(`${url.protocol}//${url.host}`)) return;
        } catch {
          // Not an address: refused below.
        }
        event.preventDefault();
      });
    },
  };
}
