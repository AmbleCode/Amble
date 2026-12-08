import type {
  BrowserWindow,
  BrowserWindowConstructorOptions,
  Session,
  WebContents,
} from "electron";
import {
  decideBrowserWindowOpenRequest,
  type PendingBrowserWindowOpenRequests,
} from "./window-open.js";

export interface BrowserLinkSessions {
  profileForSession(session: object): { id: string } | null | undefined;
  defaultSession(): object;
  isProxiedSession(session: object): boolean;
}

/** Whose links may become browser tabs. Null for any other session, such as a private preview. */
export function describeBrowserLinkSource(
  session: object,
  sessions: BrowserLinkSessions,
): { profileId?: string } | null {
  const profile = sessions.profileForSession(session);
  if (profile) return { profileId: profile.id };
  return session === sessions.defaultSession() ? { profileId: "default" } : null;
}

export interface BrowserLinkHost {
  sessions: BrowserLinkSessions;
  pending: PendingBrowserWindowOpenRequests;
  getBrowserId(source: WebContents): string | null;
  send(payload: { sourceBrowserId: string; url: string; profileId?: string }): void;
  popupOptions(openerSession: Session): BrowserWindowConstructorOptions;
  preparePopup(popupWindow: BrowserWindow): void;
}

export function installBrowserWindowOpenHandler(input: {
  contents: WebContents;
  sourceContents: WebContents;
  host: BrowserLinkHost;
}): void {
  const { contents, sourceContents, host } = input;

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

    const source = describeBrowserLinkSource(sourceContents.session, host.sessions);
    // Private previews retain their own popup session and never create ordinary tabs.
    if (!source) return { action: "deny" };
    const sourceBrowserId = host.getBrowserId(sourceContents);
    if (sourceBrowserId) {
      host.send({ sourceBrowserId, url: decision.url, ...source });
    } else {
      host.pending.add(sourceContents.id, decision.url);
    }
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
  for (const url of host.pending.take(guest.id)) {
    const source = describeBrowserLinkSource(guest.session, host.sessions);
    if (source) send({ sourceBrowserId: browserId, url, ...source });
  }
}
