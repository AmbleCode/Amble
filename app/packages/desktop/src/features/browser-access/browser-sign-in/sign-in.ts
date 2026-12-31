// HTTP Basic/Digest sign-in for browser tabs. Adapted from Hermes Agent (MIT,
// Copyright (c) 2025 Nous Research): apps/desktop/electron/preview-guest-sign-in.ts.
//
// The server's challenge is held open while the tab that hit it asks the person;
// the answer goes straight back to Chromium, which keeps it in the profile's
// memory until the app quits. Nothing here stores or logs it.
//
// Only the page in the address bar and its own origin may ask. Everything else
// gets Electron's default, an unanswered challenge, as browsers do, so an
// embedded image or frame cannot raise a password prompt over another site.
import type { AuthInfo, Session, WebContents } from "electron";

export const BROWSER_SIGN_IN_EVENT = "paseo:event:browser-sign-in";

export interface BrowserSignInRequest {
  id: number;
  origin: string;
  /** The server refused the previous answer. */
  retry: boolean;
}

export interface BrowserSignInCredentials {
  username: string;
  password: string;
}

type Answer = (username?: string, password?: string) => void;

interface Prompt extends BrowserSignInRequest {
  answers: Answer[];
  realm: string;
  topLevel: boolean;
}

interface GuestRequests {
  /** The person said no on this page; its remaining requests do not ask again. */
  declined: boolean;
  /** Same-origin addresses that another site's frame asked for. */
  foreign: Set<string>;
  /** The address of the latest top-level request, redirects included. */
  topLevelUrl: string;
  /** The first is on screen; the rest wait their turn. */
  prompts: Prompt[];
}

const FOREIGN_LIMIT = 500;

const requestsByGuest = new WeakMap<WebContents, GuestRequests>();
const watchedSessions = new WeakSet<Session>();
let nextId = 0;

function parseHttp(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return /^https?:$/.test(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
}

/** Chromium reports one request with and without its fragment and credentials. */
function addressOf(url: string): string {
  const parsed = parseHttp(url);
  return parsed ? parsed.origin + parsed.pathname + parsed.search : url;
}

/** The `login` event does not say which frame asked, so note it as requests leave. */
function watchRequestOrigins(session: Session): void {
  if (watchedSessions.has(session)) return;
  watchedSessions.add(session);
  session.webRequest.onSendHeaders({ urls: ["http://*/*", "https://*/*"] }, (details) => {
    const guest = details.webContents;
    const requests = guest && requestsByGuest.get(guest);
    if (!requests) return;
    if (details.resourceType === "mainFrame") {
      requests.topLevelUrl = addressOf(details.url);
      return;
    }
    const pageOrigin = parseHttp(guest.getURL())?.origin;
    // A frame's own document is asked for by the page around it.
    const asking = details.resourceType === "subFrame" ? details.frame?.parent : details.frame;
    if (asking?.origin !== pageOrigin && parseHttp(details.url)?.origin === pageOrigin) {
      requests.foreign.add(addressOf(details.url));
      if (requests.foreign.size > FOREIGN_LIMIT) {
        requests.foreign.delete(requests.foreign.values().next().value!);
      }
    }
  });
}

function visibleRequest(prompt: Prompt | undefined): BrowserSignInRequest | null {
  return prompt ? { id: prompt.id, origin: prompt.origin, retry: prompt.retry } : null;
}

function announce(guest: WebContents, webContentsId: number, requests: GuestRequests): void {
  const owner = guest.isDestroyed() ? null : guest.hostWebContents;
  if (!owner || owner.isDestroyed()) return;
  owner.send(BROWSER_SIGN_IN_EVENT, {
    webContentsId,
    request: visibleRequest(requests.prompts[0]),
  });
}

export function watchBrowserSignIn(guest: WebContents): void {
  const { id, session } = guest;
  const requests: GuestRequests = {
    declined: false,
    foreign: new Set(),
    prompts: [],
    topLevelUrl: "",
  };
  requestsByGuest.set(guest, requests);
  watchRequestOrigins(session);

  // The page that asked is gone, so nobody waits for the answer any more.
  const release = (gone: (prompt: Prompt) => boolean) => {
    const released = requests.prompts.filter(gone);
    if (!released.length) return;
    requests.prompts = requests.prompts.filter((prompt) => !released.includes(prompt));
    for (const prompt of released) for (const answer of prompt.answers) answer();
    announce(guest, id, requests);
  };

  guest.on("login", (event, details, authInfo: AuthInfo, callback: Answer) => {
    const origin = parseHttp(details.url)?.origin;
    const address = addressOf(details.url);
    const topLevel = details.isRequestForNavigation && address === requests.topLevelUrl;
    const ownRequest =
      !requests.declined &&
      origin === parseHttp(guest.getURL())?.origin &&
      !requests.foreign.has(address);
    if (authInfo.isProxy || !origin || !(topLevel || ownRequest)) return;

    event.preventDefault();

    // A page's parallel requests to one protected area share one question.
    const open = requests.prompts.find(
      (prompt) => prompt.origin === origin && prompt.realm === authInfo.realm,
    );
    if (open) {
      open.answers.push(callback);
      return;
    }
    requests.prompts.push({
      answers: [callback],
      id: ++nextId,
      origin,
      realm: authInfo.realm,
      retry: !details.firstAuthAttempt,
      topLevel,
    });
    if (requests.prompts.length === 1) announce(guest, id, requests);
  });

  guest.on("did-start-navigation", (details) => {
    if (details.isMainFrame && !details.isSameDocument) {
      requests.declined = false;
      requests.foreign.clear();
      release(() => true);
    }
  });
  // Stop pressed while the page itself was waiting for the password.
  guest.on("did-stop-loading", () => {
    if (!guest.isLoadingMainFrame()) release((prompt) => prompt.topLevel);
  });
  guest.on("render-process-gone", () => release(() => true));
  guest.once("destroyed", () => release(() => true));
}

export function browserSignInRequest(guest: WebContents): BrowserSignInRequest | null {
  return visibleRequest(requestsByGuest.get(guest)?.prompts[0]);
}

/** The person's answer; null means Cancel. */
export function answerBrowserSignIn(
  guest: WebContents,
  id: unknown,
  credentials: BrowserSignInCredentials | null,
): void {
  const requests = requestsByGuest.get(guest);
  if (!requests || requests.prompts[0]?.id !== id) return;
  const prompt = requests.prompts.shift()!;
  requests.declined ||= !credentials;
  for (const answer of prompt.answers) {
    if (credentials) answer(credentials.username, credentials.password);
    else answer();
  }
  announce(guest, guest.id, requests);
}
