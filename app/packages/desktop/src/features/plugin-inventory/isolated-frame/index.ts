import { randomUUID } from "node:crypto";

/**
 * Documents shown in the isolated preview frame.
 *
 * A `srcdoc` or `blob:` frame inherits the app's content policy, which admits no inline script.
 * A document served by the protocol handler carries its own policy instead. The window registers
 * a document, gets an unguessable address, and frames it. The response sandboxes itself, so the
 * page has an opaque origin and no network wherever it is loaded, whatever the frame's attributes
 * say. The app's own policy is not changed. See app/docs/decisions/isolated-plugin-frame.md.
 */

export const ISOLATED_FRAME_PREFIX = "/isolated-frame/";

export const PLUGIN_FRAME_TOO_LARGE = "PLUGIN_FRAME_TOO_LARGE";
export const PLUGIN_FRAME_REFUSED = "PLUGIN_FRAME_REFUSED";
export const PLUGIN_FRAME_NAVIGATION_BLOCKED = "PLUGIN_FRAME_NAVIGATION_BLOCKED";

/**
 * `sandbox` keeps the origin opaque: no parent, storage or cookies. No source list names a network
 * scheme, so nothing can be requested. `webrtc` is asked for too, but not every Chromium enforces it.
 */
export const ISOLATED_FRAME_POLICY = [
  "sandbox allow-scripts allow-forms",
  "default-src 'none'",
  "script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' data: blob:",
  "style-src 'unsafe-inline' data: blob:",
  "img-src data: blob:",
  "font-src data: blob:",
  "media-src data: blob:",
  "connect-src data: blob:",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'self'",
  "webrtc 'block'",
].join("; ");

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
  /** The path the document is served at. */
  create(owner: number, html: unknown): string;
  release(owner: number, path: unknown): void;
  releaseOwner(owner: number): void;
  /** A response for a frame address, or null when the path is not one. */
  respond(pathname: string): Response | null;
}

export function createIsolatedFrameStore(
  limits: IsolatedFrameLimits = ISOLATED_FRAME_LIMITS,
  newId: () => string = randomUUID,
): IsolatedFrameStore {
  const documents = new Map<string, { owner: number; html: string; bytes: number }>();
  let total = 0;

  const remove = (id: string) => {
    total -= documents.get(id)?.bytes ?? 0;
    documents.delete(id);
  };

  return {
    create(owner, html) {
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
      documents.set(id, { owner, html, bytes });
      total += bytes;
      return `${ISOLATED_FRAME_PREFIX}${id}`;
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
        "Content-Security-Policy": ISOLATED_FRAME_POLICY,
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
  };
}

/** The slice of an Electron frame the navigation rule reads. */
export interface FrameLike {
  url: string;
  parent: FrameLike | null;
}

/**
 * No policy stops a page from navigating itself, which would carry data out in the address. So a
 * navigation started by an isolated frame, or by a frame inside one, is refused. The app setting
 * the frame's address is not: the initiator is then the app's own frame.
 */
export function isIsolatedFrameNavigation(
  input: { initiator?: FrameLike | null; frame?: FrameLike | null },
  appOrigin: string,
): boolean {
  const prefix = `${appOrigin}${ISOLATED_FRAME_PREFIX}`;
  for (let frame = input.initiator ?? input.frame; frame; frame = frame.parent) {
    if (frame.url.startsWith(prefix)) return true;
  }
  return false;
}
