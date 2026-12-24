import { createHash, randomUUID } from "node:crypto";
import { BlockList, isIP } from "node:net";

/**
 * Documents shown in the isolated preview frame.
 *
 * A `srcdoc` or `blob:` frame inherits the app's content policy, which admits no inline script.
 * A document served by the protocol handler carries its own policy instead. The window registers
 * a document and gets an unguessable address. The address is not framed inside the app's own page:
 * it is shown in a separate web view (an Electron `<webview>` guest) that has an in-memory session
 * of its own, a small host page that frames the document, and WebRTC switched off by the main
 * process. The response sandboxes itself, so the page has an opaque origin and, by default, no
 * web, WebSocket or local-network requests wherever it is loaded. The app's own policy is not
 * changed.
 * See app/docs/decisions/isolated-plugin-frame.md.
 */

export const ISOLATED_FRAME_PREFIX = "/isolated-frame/";
/** The host page a web view loads. It frames the document at `ISOLATED_FRAME_PREFIX`. */
export const ISOLATED_FRAME_HOST_PREFIX = "/isolated-frame-host/";

/** One in-memory session each, so a document that has the internet shares nothing with one that has not. */
export const ISOLATED_FRAME_PARTITIONS = {
  closed: "amble-isolated-frame-closed",
  network: "amble-isolated-frame-network",
} as const;

export const PLUGIN_FRAME_TOO_LARGE = "PLUGIN_FRAME_TOO_LARGE";
export const PLUGIN_FRAME_REFUSED = "PLUGIN_FRAME_REFUSED";
export const PLUGIN_FRAME_NAVIGATION_BLOCKED = "PLUGIN_FRAME_NAVIGATION_BLOCKED";
export const PLUGIN_FRAME_REQUEST_BLOCKED = "PLUGIN_FRAME_REQUEST_BLOCKED";
export const PLUGIN_FRAME_TUNNEL_BLOCKED = "PLUGIN_FRAME_TUNNEL_BLOCKED";

/** Channels between the host page's preload and the app's web view element. */
export const ISOLATED_FRAME_MESSAGE_CHANNEL = "amble:isolated-frame:message";
export const ISOLATED_FRAME_LOADED_CHANNEL = "amble:isolated-frame:loaded";

const SHARED = [
  // An opaque origin whatever the frame element says: no parent, storage or cookies.
  "sandbox allow-scripts allow-forms",
  "object-src 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  // Chromium then treats the page as a public site, and asks permission before it may reach this
  // computer or its network. The app refuses that permission to every subframe.
  "treat-as-public-address",
];

/** The default: no source list names a network scheme, so nothing can be requested. */
export const ISOLATED_FRAME_POLICY = [
  ...SHARED,
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:",
  "style-src 'unsafe-inline' data: blob:",
  "img-src data: blob:",
  "font-src data: blob:",
  "media-src data: blob:",
  "connect-src data: blob:",
  "frame-src 'none'",
  "worker-src 'none'",
  "base-uri 'none'",
].join("; ");

/**
 * For a document whose plugin says it needs the internet: https and wss only. Which addresses those
 * may reach is decided request by request in `isAllowedFrameRequest`.
 */
export const ISOLATED_FRAME_NETWORK_POLICY = [
  ...SHARED,
  "default-src https: data: blob:",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' https: data: blob:",
  "style-src 'unsafe-inline' https: data: blob:",
  "img-src https: data: blob:",
  "font-src https: data: blob:",
  "media-src https: data: blob:",
  "connect-src https: wss: data: blob:",
  "frame-src https: data: blob:",
  "worker-src https: data: blob:",
].join("; ");

/** IPv4 and IPv6 ranges that are not the public internet. */
const PRIVATE = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  PRIVATE.addSubnet(address, prefix, "ipv4");
}
// IPv6 is allowed only from global unicast, minus the ranges that wrap or document other addresses.
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");
const WRAPPED_V6 = new BlockList();
WRAPPED_V6.addSubnet("2001::", 32, "ipv6");
WRAPPED_V6.addSubnet("2001:db8::", 32, "ipv6");
WRAPPED_V6.addSubnet("2002::", 16, "ipv6");

/**
 * Whether `address` is on the public internet and not on one of this computer's own networks.
 * `localSubnets` are this computer's interface addresses in CIDR form, which also covers a network
 * that hands out public addresses.
 */
export function isPublicAddress(address: string, localSubnets: readonly string[] = []): boolean {
  const family = isIP(address);
  if (!family) return false;
  const kind = family === 4 ? "ipv4" : "ipv6";
  const local = new BlockList();
  for (const subnet of localSubnets) {
    const [base, prefix] = subnet.split("/");
    local.addSubnet(base!, Number(prefix), isIP(base!) === 4 ? "ipv4" : "ipv6");
  }
  if (local.check(address, kind) || PRIVATE.check(address, kind)) return false;
  if (family === 4) return true;
  return GLOBAL_V6.check(address, "ipv6") && !WRAPPED_V6.check(address, "ipv6");
}

const REFUSED_NAME = /(?:^localhost$|\.(?:localhost|local|internal|home\.arpa)$)/u;

/**
 * The addresses a name or literal address resolves to, or null when any is not on the public
 * internet (every one must be: a name that also answers with a local address is refused).
 */
export async function resolvePublicHost(
  hostname: string,
  input: {
    resolve: (host: string) => Promise<readonly string[]>;
    localSubnets: () => readonly string[];
  },
): Promise<string[] | null> {
  const host = hostname.replace(/^\[|\]$/gu, "").replace(/\.$/u, "");
  if (!host || REFUSED_NAME.test(host)) return null;
  try {
    const addresses = isIP(host) ? [host] : await input.resolve(host);
    const subnets = input.localSubnets();
    return addresses.length > 0 && addresses.every((found) => isPublicAddress(found, subnets))
      ? [...addresses]
      : null;
  } catch {
    return null;
  }
}

/**
 * Whether a request from an isolated frame may leave. Called for every request and every redirect
 * hop, so a public address cannot hand the frame on to a private one. This is the second layer:
 * the web view's proxy checks again, at the connection, with the address it then connects to.
 */
export async function isAllowedFrameRequest(
  url: string,
  input: {
    networked: boolean;
    appOrigin: string;
    resolve: (host: string) => Promise<readonly string[]>;
    localSubnets: () => readonly string[];
  },
): Promise<boolean> {
  if (
    url.startsWith(`${input.appOrigin}${ISOLATED_FRAME_PREFIX}`) ||
    url.startsWith(`${input.appOrigin}${ISOLATED_FRAME_HOST_PREFIX}`)
  ) {
    return true;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol === "data:" || parsed.protocol === "blob:") return true;
  if (!input.networked || (parsed.protocol !== "https:" && parsed.protocol !== "wss:")) {
    return false;
  }
  return (await resolvePublicHost(parsed.hostname, input)) !== null;
}

export interface IsolatedFrameLimits {
  documentBytes: number;
  totalBytes: number;
  documents: number;
}

export const ISOLATED_FRAME_LIMITS: IsolatedFrameLimits = {
  documentBytes: 32 * 1024 * 1024,
  totalBytes: 128 * 1024 * 1024,
  documents: 64,
};

export interface IsolatedFrameStore {
  /** The path the document is served at. `network` allows it public https and wss. */
  create(owner: number, html: unknown, network?: boolean): string;
  /** Whether the document at this path was registered with network access. */
  isNetworked(pathname: string): boolean;
  /** Who registered the document at this address (or its host page address), if anyone. */
  ownerOf(pathname: string): number | null;
  release(owner: number, path: unknown): void;
  releaseOwner(owner: number): void;
  /** A response for a frame address, or null when the path is not one. */
  respond(pathname: string): Response | null;
  /** The host page for a registered document, or null when the path is not a host page address. */
  respondHost(pathname: string, appOrigin: string): Response | null;
}

export function createIsolatedFrameStore(
  limits: IsolatedFrameLimits = ISOLATED_FRAME_LIMITS,
  newId: () => string = randomUUID,
): IsolatedFrameStore {
  const documents = new Map<
    string,
    { owner: number; html: string; bytes: number; network: boolean }
  >();
  let total = 0;

  const remove = (id: string) => {
    total -= documents.get(id)?.bytes ?? 0;
    documents.delete(id);
  };

  return {
    create(owner, html, network = false) {
      if (typeof html !== "string") {
        throw new Error(`${PLUGIN_FRAME_REFUSED}: the document must be text`);
      }
      const bytes = Buffer.byteLength(html);
      if (
        bytes > limits.documentBytes ||
        total + bytes > limits.totalBytes ||
        documents.size >= limits.documents
      ) {
        throw new Error(`${PLUGIN_FRAME_TOO_LARGE}: the preview is over the isolated frame limit`);
      }
      const id = newId();
      documents.set(id, { owner, html, bytes, network });
      total += bytes;
      return `${ISOLATED_FRAME_PREFIX}${id}`;
    },
    isNetworked(pathname) {
      return documents.get(pathname.slice(pathname.lastIndexOf("/") + 1))?.network === true;
    },
    ownerOf(pathname) {
      return documents.get(pathname.slice(pathname.lastIndexOf("/") + 1))?.owner ?? null;
    },
    release(owner, path) {
      if (typeof path !== "string") return;
      const id = path.slice(path.lastIndexOf("/") + 1);
      if (documents.get(id)?.owner === owner) remove(id);
    },
    releaseOwner(owner) {
      for (const [id, document] of documents) if (document.owner === owner) remove(id);
    },
    respond(pathname) {
      if (!pathname.startsWith(ISOLATED_FRAME_PREFIX)) return null;
      const found = documents.get(pathname.slice(ISOLATED_FRAME_PREFIX.length));
      // Never fall through to the app: an unknown address must not load the app in the frame.
      const headers = {
        "Content-Security-Policy": found?.network
          ? ISOLATED_FRAME_NETWORK_POLICY
          : ISOLATED_FRAME_POLICY,
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-DNS-Prefetch-Control": "off",
      };
      return found
        ? new Response(found.html, { headers })
        : new Response("", { status: 404, headers });
    },
    respondHost(pathname, appOrigin) {
      if (!pathname.startsWith(ISOLATED_FRAME_HOST_PREFIX)) return null;
      const id = pathname.slice(ISOLATED_FRAME_HOST_PREFIX.length);
      const found = documents.get(id);
      const headers = {
        "Content-Security-Policy": hostPagePolicy(appOrigin),
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      };
      return found
        ? new Response(hostPage(id), { headers })
        : new Response("", { status: 404, headers });
    },
  };
}

/**
 * What the host page does, and all it does: tell the app when the document has loaded, pass the
 * document's messages to the app and the app's to the document. It runs in the web view's main
 * frame, where the preload's relay is. The document runs in a frame inside it, which gets neither
 * the relay nor any other bridge.
 */
const HOST_PAGE_SCRIPT = `(() => {
  const relay = window.ambleFrameRelay;
  const frame = document.getElementById("document");
  if (!relay || !frame) return;
  frame.addEventListener("load", () => relay.loaded());
  window.addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow) return;
    let text;
    try { text = JSON.stringify(event.data); } catch { return; }
    if (typeof text === "string") relay.toHost(text);
  });
  relay.onHostMessage((text) => {
    try { frame.contentWindow.postMessage(JSON.parse(text), "*"); } catch {}
  });
})();`;

export const HOST_PAGE_SCRIPT_HASH = `sha256-${createHash("sha256").update(HOST_PAGE_SCRIPT).digest("base64")}`;

export function hostPagePolicy(appOrigin: string): string {
  return [
    "default-src 'none'",
    `script-src '${HOST_PAGE_SCRIPT_HASH}'`,
    "style-src 'unsafe-inline'",
    // Wide on purpose. A navigation this policy blocks replaces the document with an error page;
    // one the main process cancels (`will-frame-navigate`) leaves it as it was. The main process,
    // the request check and the proxy are what refuse; see `isRefusedFrameNavigation`.
    `frame-src ${appOrigin}${ISOLATED_FRAME_PREFIX} * data: blob: ${new URL(appOrigin).protocol}`,
    "base-uri 'none'",
    "form-action 'none'",
    "object-src 'none'",
  ].join("; ");
}

/** The ids are random UUIDs, but the page is built from the id, so it is checked again here. */
export function hostPage(id: string): string {
  const safe = /^[\da-f-]{8,64}$/u.test(id) ? id : "invalid";
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%;overflow:hidden;background:transparent}iframe{display:block;border:0;width:100%;height:100%;color-scheme:normal;background:transparent}</style></head><body><iframe id="document" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" src="${ISOLATED_FRAME_PREFIX}${safe}"></iframe><script>${HOST_PAGE_SCRIPT}</script></body></html>`;
}

/** The slice of an Electron frame the navigation rule reads. */
export interface FrameLike {
  url: string;
  parent: FrameLike | null;
}

/** The isolated frame that is `frame` or contains it, if any. */
export function isolatedAncestor<Frame extends FrameLike>(
  frame: Frame | null | undefined,
  appOrigin: string,
): Frame | null {
  const prefix = `${appOrigin}${ISOLATED_FRAME_PREFIX}`;
  for (let current = frame ?? null; current; current = current.parent as Frame | null) {
    if (current.url.startsWith(prefix)) return current;
  }
  return null;
}

/**
 * No policy stops a page from navigating itself, which would carry data out in the address and
 * would leave a document this module no longer recognises. So an isolated page cannot navigate
 * itself or anything outside it. The app setting the frame's address is not refused: the initiator
 * is then the app's own frame. With network access, frames the page embeds may move about inside
 * it, as their requests are still checked.
 */
export function isRefusedFrameNavigation(
  input: { initiator?: FrameLike | null; frame?: FrameLike | null },
  appOrigin: string,
  networked: (url: string) => boolean,
): boolean {
  const source = isolatedAncestor(input.initiator ?? input.frame, appOrigin);
  if (!source) return false;
  if (!networked(source.url)) return true;
  return !isolatedAncestor(input.frame?.parent, appOrigin);
}
