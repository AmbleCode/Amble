import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
  MenuItemConstructorOptions,
  Session,
  WebContents,
} from "electron";
import {
  decideBrowserWindowOpenRequest,
  type BrowserWindowOpenLink,
  type PendingBrowserWindowOpenRequests,
} from "./window-open.js";

/** How long a click or key press vouches for a window, matching Chromium's user activation. */
const USER_GESTURE_LIFETIME_MS = 5_000;

export interface BrowserLinkSessions {
  profileForSession(session: object): { id: string } | null | undefined;
  defaultSession(): object;
  isProxiedSession(session: object): boolean;
}

/**
 * Whose links may become browser tabs. Null for any other session, such as a private preview.
 * A tab routed through another computer names no profile: the app page copies the profile and
 * route from the source tab, so the new tab is routed the same way.
 */
export function describeBrowserLinkSource(
  session: object,
  sessions: BrowserLinkSessions,
): { profileId?: string } | null {
  const profile = sessions.profileForSession(session);
  if (profile) return { profileId: profile.id };
  if (session === sessions.defaultSession()) return { profileId: "default" };
  return sessions.isProxiedSession(session) ? {} : null;
}

export interface BrowserLinkRequest extends BrowserWindowOpenLink {
  sourceBrowserId: string;
  profileId?: string;
  /** The person chose "Open Link in New Tab", which overrides the link setting. */
  inApp?: true;
}

export interface BrowserLinkHost {
  sessions: BrowserLinkSessions;
  pending: PendingBrowserWindowOpenRequests;
  getBrowserId(source: WebContents): string | null;
  send(request: BrowserLinkRequest): void;
  popupOptions(openerSession: Session): BrowserWindowConstructorOptions;
  preparePopup(popupWindow: BrowserWindow): void;
}

/** Remembers this page's last click or key press; each one vouches for a single window. */
function trackUserGesture(contents: WebContents): () => boolean {
  let gestureAt: number | null = null;
  contents.on("before-mouse-event", (_event, mouse) => {
    if (mouse.type === "mouseDown") gestureAt = Date.now();
  });
  contents.on("before-input-event", (_event, key) => {
    if (key.type === "keyDown" && key.key !== "Escape" && !key.isAutoRepeat) gestureAt = Date.now();
  });
  return () => {
    const recent = gestureAt !== null && Date.now() - gestureAt <= USER_GESTURE_LIFETIME_MS;
    gestureAt = null;
    return recent;
  };
}

/** Sends a link to the app page, or holds it until the page has registered the tab. */
function requestBrowserTab(
  sourceContents: WebContents,
  host: BrowserLinkHost,
  link: BrowserWindowOpenLink & { inApp?: true },
): void {
  const source = describeBrowserLinkSource(sourceContents.session, host.sessions);
  // Private previews retain their own popup session and never create ordinary tabs.
  if (!source) return;
  const sourceBrowserId = host.getBrowserId(sourceContents);
  if (sourceBrowserId) {
    host.send({ sourceBrowserId, ...source, ...link });
  } else {
    host.pending.add(sourceContents.id, link);
  }
}

/** The right-click choices for a web link in a browser tab. Other schemes get none. */
export function buildBrowserLinkMenuItems(input: {
  linkUrl: string;
  sourceContents: WebContents;
  host: BrowserLinkHost;
  openExternal(url: string): void;
  copy(text: string): void;
}): MenuItemConstructorOptions[] {
  const { linkUrl, sourceContents, host } = input;
  if (!/^https?:/i.test(linkUrl)) return [];
  const canOpenTab = describeBrowserLinkSource(sourceContents.session, host.sessions) !== null;
  return [
    ...(canOpenTab
      ? [
          {
            label: "Open Link in New Tab",
            click: () => requestBrowserTab(sourceContents, host, { url: linkUrl, inApp: true }),
          },
        ]
      : []),
    { label: "Open Link in Default Browser", click: () => input.openExternal(linkUrl) },
    { label: "Copy Link Address", click: () => input.copy(linkUrl) },
    { type: "separator" },
  ];
}

export function installBrowserWindowOpenHandler(input: {
  contents: WebContents;
  sourceContents: WebContents;
  host: BrowserLinkHost;
}): void {
  const { contents, sourceContents, host } = input;
  const takeUserGesture = trackUserGesture(contents);

  contents.setWindowOpenHandler(({ url, disposition, frameName, features, postBody }) => {
    const decision = decideBrowserWindowOpenRequest({
      url,
      disposition,
      frameName,
      features,
      hasPostBody: postBody !== undefined && postBody !== null,
    });

    if (decision.kind === "deny") {
      return { action: "deny" };
    }
    if (decision.kind === "popup") {
      return {
        action: "allow",
        overrideBrowserWindowOptions: host.popupOptions(sourceContents.session),
      };
    }

    requestBrowserTab(sourceContents, host, {
      url: decision.url,
      ...(disposition === "background-tab" ? { background: true as const } : {}),
      ...(takeUserGesture() ? { userInitiated: true as const } : {}),
    });
    return { action: "deny" };
  });

  contents.on("did-create-window", (popupWindow) => {
    host.preparePopup(popupWindow);
    installBrowserWindowOpenHandler({
      contents: popupWindow.webContents,
      sourceContents,
      host,
    });
  });
}

/** Delivers links a tab asked for before the app page had registered it. */
export function flushPendingBrowserLinks(input: {
  guest: WebContents;
  browserId: string;
  host: Pick<BrowserLinkHost, "sessions" | "pending">;
  send: BrowserLinkHost["send"];
}): void {
  const { guest, browserId, host, send } = input;
  for (const link of host.pending.take(guest.id)) {
    const source = describeBrowserLinkSource(guest.session, host.sessions);
    if (source) send({ sourceBrowserId: browserId, ...source, ...link });
  }
}
