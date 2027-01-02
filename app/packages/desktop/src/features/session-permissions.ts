// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { BrowserWindow, Session, WebContents } from "electron";
import type { ExternalProtocolPolicy } from "./external-protocol-policy.js";
import type { AddonCapture } from "./plugin-inventory/addon-capture/index.js";

/**
 * Subset of Electron's `Session` surface needed to enforce permission handlers.
 */
export type PermissionSessionLike = Pick<
  Session,
  "setPermissionCheckHandler" | "setPermissionRequestHandler" | "setDevicePermissionHandler"
> &
  Partial<Pick<Session, "setUSBProtectedClassesHandler" | "setBluetoothPairingHandler">>;

type SessionPermissionPolicyKind = "app" | "browser-webview";

const BROWSER_WEBVIEW_ALLOWED_PERMISSIONS = new Set<string>([
  "fullscreen",
  "clipboard-sanitized-write",
]);

const APP_ALLOWED_PERMISSIONS = new Set<string>([
  "notifications",
  "clipboard-read",
  "clipboard-sanitized-write",
  "fullscreen",
]);

/** What Amble's own window uses beyond the base set above. */
export const APP_WINDOW_PERMISSION_NEEDS = {
  // Remote desktop input, keeping the screen awake, and picking files and folders.
  // The last three let the window reach hosts on this computer and the local network.
  mainFrame: [
    "pointerLock",
    "keyboardLock",
    "screen-wake-lock",
    "fileSystem",
    "local-network-access",
    "local-network",
    "loopback-network",
  ],
  // Scanning a pairing code.
  camera: true,
  // Links the app's own page hands to another program: support mail and Amble's own links.
  externalSchemes: ["mailto:", "amble:", "lyre:"],
  // Previews embedded in the app's page.
  subframe: ["fullscreen", "clipboard-sanitized-write"],
} as const;

interface AppSessionPermissionOptions {
  trustedOrigin: string | null;
  mainFrame?: readonly string[];
  camera?: boolean;
  subframe?: readonly string[];
  externalSchemes?: readonly string[];
  /** Add-on frames with their own consent rules; see plugin-inventory/addon-capture. */
  addonFrames?: AddonCapture;
  externalProtocolPolicy?: Pick<ExternalProtocolPolicy, "authorize">;
  resolveParentWindow?: (webContents: WebContents) => BrowserWindow | null;
}

const configuredSessionPolicies = new WeakMap<object, SessionPermissionPolicyKind>();

/**
 * Extracts `scheme://host[:port]` from a URL or origin string, including custom
 * privileged schemes such as `paseo://app/` whose WHATWG `URL.origin` is `"null"`.
 */
export function extractOrigin(raw: string | undefined): string | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.origin && parsed.origin !== "null") {
      return parsed.origin;
    }
    if (parsed.protocol && parsed.host) {
      return `${parsed.protocol}//${parsed.host}`;
    }
    return null;
  } catch {
    return null;
  }
}

function installSharedDeviceDenyHandlers(targetSession: PermissionSessionLike): void {
  targetSession.setDevicePermissionHandler(() => false);
  targetSession.setUSBProtectedClassesHandler?.((details) => details.protectedClasses);
  targetSession.setBluetoothPairingHandler?.((_details, callback) => {
    callback({ confirmed: false });
  });
}

function isTrustedAppMainFrame(input: {
  webContents: { getType: () => string } | null;
  isMainFrame: boolean;
  originCandidate: string | undefined;
  trustedOrigin: string | null;
}): boolean {
  if (input.trustedOrigin === null || !input.webContents || !input.isMainFrame) {
    return false;
  }
  if (input.webContents.getType() === "webview") {
    return false;
  }
  return extractOrigin(input.originCandidate) === input.trustedOrigin;
}

/** Whether the page holding a frame is Amble's own window. */
function isEmbeddedInApp(input: {
  webContents: { getType: () => string; getURL?: () => string } | null;
  embeddingOrigin: string | undefined;
  trustedOrigin: string | null;
}): boolean {
  if (input.trustedOrigin === null || input.webContents?.getType() === "webview") {
    return false;
  }
  // Electron passes no contents for a cross-origin frame's check, only the embedding origin.
  const embedder = input.webContents ? input.webContents.getURL?.() : input.embeddingOrigin;
  return extractOrigin(embedder) === input.trustedOrigin;
}

function isAllowedExternalUrl(url: string | undefined, schemes: ReadonlySet<string>): boolean {
  return !!url && URL.canParse(url) && schemes.has(new URL(url).protocol);
}

function isAllowedMediaRequest(mediaTypes: unknown, camera: boolean): boolean {
  return (
    Array.isArray(mediaTypes) &&
    mediaTypes.length > 0 &&
    mediaTypes.every((type) => type === "audio" || (camera && type === "video"))
  );
}

/**
 * Resolves the expected origin of Amble's own desktop UI window, returning `null`
 * if the dev server URL cannot be parsed so callers fail closed.
 */
export function resolveAppTrustedOrigin(input: {
  isPackaged: boolean;
  appScheme: string;
  devServerUrl: string;
}): string | null {
  if (input.isPackaged) {
    return extractOrigin(`${input.appScheme}://app/`);
  }
  return extractOrigin(input.devServerUrl);
}

/**
 * Installs a deny-by-default permission policy on an embedded browser webview
 * session, allowing only non-sensitive UX permissions (`fullscreen`,
 * `clipboard-sanitized-write`). Safe to call repeatedly on the same session.
 */
export function installBrowserWebviewSessionPermissions(
  targetSession: PermissionSessionLike,
): void {
  if (configuredSessionPolicies.get(targetSession) === "browser-webview") {
    return;
  }
  configuredSessionPolicies.set(targetSession, "browser-webview");

  targetSession.setPermissionCheckHandler((_webContents, permission) => {
    return BROWSER_WEBVIEW_ALLOWED_PERMISSIONS.has(permission);
  });
  targetSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    callback(BROWSER_WEBVIEW_ALLOWED_PERMISSIONS.has(permission));
  });
  installSharedDeviceDenyHandlers(targetSession);
}

/**
 * Installs a fail-closed permission policy on the desktop app's own session so
 * only the trusted top-level Amble UI frame can use microphone audio,
 * notifications, clipboard, and fullscreen while embedded subframes and device
 * APIs stay denied. The options name anything further the window needs. Safe to call repeatedly on the same session.
 */
export function installAppSessionPermissions(
  targetSession: PermissionSessionLike,
  options: AppSessionPermissionOptions,
): void {
  if (configuredSessionPolicies.get(targetSession) === "app") {
    return;
  }
  configuredSessionPolicies.set(targetSession, "app");
  const camera = options.camera === true;
  const mainFrame = new Set<string>([...APP_ALLOWED_PERMISSIONS, ...(options.mainFrame ?? [])]);
  const subframe = new Set<string>(options.subframe);
  const externalSchemes = new Set<string>(options.externalSchemes);

  targetSession.setPermissionCheckHandler((webContents, permission, requestingOrigin, details) => {
    const addon = options.addonFrames?.check(webContents, permission, requestingOrigin, details);
    if (typeof addon === "boolean") return addon;
    if (!details.isMainFrame) {
      return (
        subframe.has(permission) &&
        isEmbeddedInApp({
          webContents,
          embeddingOrigin: details.embeddingOrigin,
          trustedOrigin: options.trustedOrigin,
        })
      );
    }
    if (
      !isTrustedAppMainFrame({
        webContents,
        isMainFrame: details.isMainFrame,
        originCandidate: requestingOrigin || details.requestingUrl,
        trustedOrigin: options.trustedOrigin,
      })
    ) {
      return false;
    }
    if (permission === "media") {
      return details.mediaType === "audio" || (camera && details.mediaType === "video");
    }
    return mainFrame.has(permission);
  });

  targetSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const mediaDetails = details as { securityOrigin?: string; mediaTypes?: unknown };
    if (options.addonFrames?.request(webContents, permission, callback, details)) return;
    if (!details.isMainFrame) {
      callback(
        subframe.has(permission) &&
          isEmbeddedInApp({
            webContents,
            embeddingOrigin: (details as { embeddingOrigin?: string }).embeddingOrigin,
            trustedOrigin: options.trustedOrigin,
          }),
      );
      return;
    }
    if (
      !isTrustedAppMainFrame({
        webContents,
        isMainFrame: details.isMainFrame,
        originCandidate: mediaDetails.securityOrigin || details.requestingUrl,
        trustedOrigin: options.trustedOrigin,
      })
    ) {
      callback(false);
      return;
    }
    if (permission === "openExternal") {
      const { externalURL } = details as { externalURL?: string };
      if (isAllowedExternalUrl(externalURL, externalSchemes)) {
        callback(true);
        return;
      }
      const policy = options.externalProtocolPolicy;
      if (!externalURL || !policy) {
        callback(false);
        return;
      }
      const parentWindow = options.resolveParentWindow?.(webContents) ?? null;
      void (async () => {
        try {
          callback(await policy.authorize(externalURL, { parentWindow }));
        } catch {
          callback(false);
        }
      })();
      return;
    }
    if (permission === "media") {
      callback(isAllowedMediaRequest(mediaDetails.mediaTypes, camera));
      return;
    }
    callback(mainFrame.has(permission));
  });

  installSharedDeviceDenyHandlers(targetSession);
}
