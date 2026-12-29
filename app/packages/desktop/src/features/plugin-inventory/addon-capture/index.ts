/**
 * Recording inside an add-on interface: camera, microphone and screen, for the Video editor's own
 * origin only, each asked for when the person starts it. It follows the website permission rules:
 * native dialog, "Don't allow" as default and cancel, one prompt at a time, bound to the exact frame
 * and origin, forgotten on navigation or close. The screen or window is always chosen by the person.
 */
import {
  BrowserWindow,
  desktopCapturer,
  dialog,
  systemPreferences,
  type Session,
  type WebContents,
} from "electron";
import { withNativeApproval } from "../../safety/native-approval/index.js";
import {
  createDocumentPermissionHandlers,
  type DocumentPermissionHandlers,
  type WebsitePermissionPrompt,
} from "../../browser-access/website-permissions/index.js";

// Registered in docs/diagnostic-codes.md.
export const ADDON_CAPTURE_OS_DENIED = "ADDON_CAPTURE_OS_DENIED";
export const ADDON_CAPTURE_UNAVAILABLE = "ADDON_CAPTURE_UNAVAILABLE";

/** Add-on origins that may ask to record, and the name people know them by. */
const RECORDERS: Readonly<Record<string, string>> = {
  "addon-video-editor": "Video editor",
};
const SOURCES_PER_PAGE = 6;

export interface CaptureSource {
  id: string;
  name: string;
}

export interface AddonCaptureDeps {
  /** One native message box; resolves with the index of the chosen button. */
  ask(
    contents: WebContents,
    options: { message: string; detail: string; buttons: string[] },
  ): Promise<number>;
  sources(kind: "screen" | "window"): Promise<CaptureSource[]>;
  /** False when the operating system refuses this device or screen recording. */
  osAllows(kind: "camera" | "microphone" | "screen"): Promise<boolean>;
  platform: NodeJS.Platform;
  warn(message: string): void;
}

export interface AddonCapture {
  /**
   * Answers a permission request or check from an add-on frame, and returns whether it did.
   * Everything else is left to the caller's own policy.
   */
  request: (...args: Parameters<DocumentPermissionHandlers["request"]>) => boolean;
  check: (...args: Parameters<DocumentPermissionHandlers["check"]>) => boolean | null;
  displayMedia: NonNullable<Parameters<Session["setDisplayMediaRequestHandler"]>[0]>;
}

function parse(url: string | undefined): URL | null {
  try {
    return new URL(url ?? "");
  } catch {
    return null;
  }
}

const defaults: AddonCaptureDeps = {
  async ask(contents, options) {
    const box: Electron.MessageBoxOptions = {
      type: "question",
      title: "Recording permission",
      ...options,
      defaultId: 0,
      cancelId: 0,
      noLink: true,
    };
    const parent = BrowserWindow.fromWebContents(contents);
    const result = await withNativeApproval(() =>
      parent && !parent.isDestroyed()
        ? dialog.showMessageBox(parent, box)
        : dialog.showMessageBox(box),
    );
    return result.response;
  },
  async sources(kind) {
    const found = await desktopCapturer.getSources({
      types: [kind],
      thumbnailSize: { width: 0, height: 0 },
    });
    return found.map(({ id, name }) => ({ id, name }));
  },
  async osAllows(kind) {
    if (process.platform !== "darwin" && process.platform !== "win32") return true;
    const status = systemPreferences.getMediaAccessStatus(kind);
    if (status === "denied" || status === "restricted") return false;
    if (status === "not-determined" && process.platform === "darwin" && kind !== "screen") {
      return systemPreferences.askForMediaAccess(kind);
    }
    return true;
  },
  platform: process.platform,
  warn: (message) => console.warn(message),
};

export function createAddonCapture(input: {
  session: Session;
  /** The app's own origin, for example `paseo://app`. Only it may frame a recorder. */
  appOrigin: string | null;
  scheme: string;
  deps?: Partial<AddonCaptureDeps>;
}): AddonCapture {
  const deps = { ...defaults, ...input.deps };

  const recorderOrigin = (url: string | undefined): string | null => {
    const parsed = parse(url);
    if (!parsed || parsed.protocol !== `${input.scheme}:`) return null;
    return Object.hasOwn(RECORDERS, parsed.host) ? `${input.scheme}://${parsed.host}` : null;
  };
  const isApp = (url: string | undefined) => {
    const parsed = parse(url);
    return !!parsed && `${parsed.protocol}//${parsed.host}` === input.appOrigin;
  };
  const nameOf = (origin: string) => RECORDERS[new URL(origin).host]!;

  async function osBlocked(
    contents: WebContents,
    kind: "camera" | "microphone" | "screen",
  ): Promise<void> {
    const what = kind === "screen" ? "screen recording" : `the ${kind}`;
    deps.warn(`[addon-capture] ${ADDON_CAPTURE_OS_DENIED}: the system refuses ${what}`);
    const where =
      deps.platform === "darwin"
        ? `System Settings > Privacy & Security > ${
            kind === "screen" ? "Screen Recording" : `${kind[0]!.toUpperCase()}${kind.slice(1)}`
          }`
        : "your system's privacy settings";
    await deps.ask(contents, {
      message: `This computer is blocking ${what}`,
      detail: `Allow Amble in ${where}, then restart Amble.\n\n${ADDON_CAPTURE_OS_DENIED}`,
      buttons: ["OK"],
    });
  }

  async function consent(prompt: WebsitePermissionPrompt): Promise<boolean> {
    const devices = prompt.capabilities.filter((capability) => capability !== "notifications");
    if (devices.length !== prompt.capabilities.length) return false;
    const answer = await deps.ask(prompt.contents, {
      message: `${nameOf(prompt.origin)} wants to use your ${devices.join(" and ")}`,
      detail:
        "The add-on will be able to record from this computer while it stays open. " +
        "Access lasts until the add-on reloads or closes.",
      buttons: ["Don't allow", "Allow"],
    });
    if (answer !== 1) return false;
    for (const device of devices) {
      if (!(await deps.osAllows(device as "camera" | "microphone"))) {
        await osBlocked(prompt.contents, device as "camera" | "microphone");
        return false;
      }
    }
    return true;
  }

  // The consent core sees the app page as the embedder and only a recorder origin as the asker.
  const documents = createDocumentPermissionHandlers(input.session, consent, (url) => {
    const recorder = recorderOrigin(url);
    if (recorder) return recorder;
    return isApp(url) ? input.appOrigin : null;
  });

  const fromRecorder = (contents: WebContents | null, url: string | undefined, main: boolean) =>
    !main && !!contents && isApp(contents.getURL()) && recorderOrigin(url) !== null;

  async function choose(contents: WebContents, name: string) {
    const kindAnswer = await deps.ask(contents, {
      message: `${name} wants to record your screen`,
      detail: `Choose what to record.${deps.platform === "win32" ? " If it asks for sound, this computer's sound is recorded too." : ""}`,
      buttons: ["Don't allow", "Choose a screen", "Choose a window"],
    });
    if (kindAnswer !== 1 && kindAnswer !== 2) return null;
    if (!(await deps.osAllows("screen"))) {
      await osBlocked(contents, "screen");
      return null;
    }
    const sources = await deps.sources(kindAnswer === 1 ? "screen" : "window");
    if (!sources.length) {
      deps.warn(`[addon-capture] ${ADDON_CAPTURE_UNAVAILABLE}: nothing to record`);
      await deps.ask(contents, {
        message: "There is nothing to record",
        detail: ADDON_CAPTURE_UNAVAILABLE,
        buttons: ["OK"],
      });
      return null;
    }
    for (
      let from = 0;
      ;
      from = from + SOURCES_PER_PAGE < sources.length ? from + SOURCES_PER_PAGE : 0
    ) {
      const page = sources.slice(from, from + SOURCES_PER_PAGE);
      const more = sources.length > SOURCES_PER_PAGE;
      const answer = await deps.ask(contents, {
        message: kindAnswer === 1 ? "Which screen?" : "Which window?",
        detail: `${name} records only what you pick.`,
        buttons: [
          "Don't allow",
          ...page.map((source) => source.name.slice(0, 80) || "Untitled"),
          ...(more ? ["More…"] : []),
        ],
      });
      if (answer >= 1 && answer <= page.length) return page[answer - 1]!;
      if (!more || answer !== page.length + 1) return null;
    }
  }

  /**
   * Electron 44 asks about a screen in two steps: a permission request that names no device
   * (the same shape as the old desktop-capture call), then the display-media handler. The person
   * chooses at the first step, and the second step only carries out that one choice.
   */
  interface Approval {
    contents: WebContents;
    url: string;
    video: CaptureSource;
    at: number;
  }
  const APPROVAL_MS = 60_000;
  let approval: Approval | null = null;
  let choosing = false;

  function askForScreen(contents: WebContents, url: string, callback: (allowed: boolean) => void) {
    const origin = recorderOrigin(url);
    if (!origin || choosing) {
      callback(false);
      return;
    }
    choosing = true;
    approval = null;
    void (async () => {
      try {
        const video = await choose(contents, nameOf(origin));
        const frame = contents.mainFrame.framesInSubtree.find(
          (candidate) => !candidate.detached && recorderOrigin(candidate.url) === origin,
        );
        if (!video || !frame || contents.isDestroyed()) return callback(false);
        approval = { contents, url: frame.url, video, at: Date.now() };
        callback(true);
      } catch (error) {
        deps.warn(`[addon-capture] ${ADDON_CAPTURE_UNAVAILABLE}: ${String(error)}`);
        callback(false);
      } finally {
        choosing = false;
      }
    })();
  }

  return {
    request(contents, permission, callback, details) {
      const url = details.requestingUrl;
      if (!fromRecorder(contents, url, details.isMainFrame)) return false;
      const mediaTypes = (details as { mediaTypes?: unknown }).mediaTypes;
      const noDevice = Array.isArray(mediaTypes) && mediaTypes.length === 0;
      // A screen request: the person chooses what to record now, before anything is allowed.
      if (permission === "display-capture" || (permission === "media" && noDevice)) {
        askForScreen(contents, url!, callback);
        return true;
      }
      if (permission !== "media") return false;
      documents.request(contents, permission, callback, details);
      return true;
    },
    check(contents, permission, requestingOrigin, details) {
      const url = details.securityOrigin ?? requestingOrigin;
      if (!fromRecorder(contents, url, details.isMainFrame)) return null;
      // The choice is made in request; this only lets Chromium go on to ask.
      if (permission === "display-capture") return true;
      if (permission !== "media") return null;
      return documents.check(contents, permission, requestingOrigin, details);
    },
    displayMedia(request, callback) {
      const refuse = (reason: string) => {
        deps.warn(
          `[addon-capture] ${ADDON_CAPTURE_UNAVAILABLE}: screen request refused: ${reason}`,
        );
        callback({});
      };
      const frame = request.frame;
      const origin = recorderOrigin(frame?.url);
      const top = frame?.top;
      // Frames are compared by their process and routing ids as well, since Electron may hand
      // back a second object for the same frame.
      const same = (a: { processId: number; routingId: number }, b: typeof a) =>
        a === b || (a.processId === b.processId && a.routingId === b.routingId);
      if (!frame || !origin) return refuse("not a recorder frame");
      if (!top || same(top, frame) || !isApp(top.url)) return refuse("not framed by the app");
      if (!request.userGesture) return refuse("no click behind it");
      if (!request.videoRequested) return refuse("no video requested");
      const chosen = approval;
      approval = null;
      if (!chosen || Date.now() - chosen.at > APPROVAL_MS) return refuse("no screen was chosen");
      const contents = BrowserWindow.getAllWindows()
        .map((window) => window.webContents)
        .find((candidate) => same(candidate.mainFrame, top));
      if (!contents || contents !== chosen.contents || contents.isDestroyed()) {
        return refuse("the app window changed");
      }
      if (frame.detached || frame.url !== chosen.url) return refuse("the page changed");
      callback({
        video: chosen.video,
        ...(request.audioRequested && deps.platform === "win32"
          ? { audio: "loopback" as const }
          : {}),
      });
    },
  };
}
