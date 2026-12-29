import { BrowserWindow, dialog, type Session, type WebContents } from "electron";
import { withNativeApproval } from "../../safety/native-approval/index.js";

type Capability = "camera" | "microphone" | "notifications";
export interface WebsitePermissionPrompt {
  contents: WebContents;
  origin: string;
  embeddingOrigin: string;
  capabilities: Capability[];
}

function originOf(url: string | undefined): string | null {
  try {
    const parsed = new URL(url ?? "");
    return ["https:", "http:"].includes(parsed.protocol) ? parsed.origin : null;
  } catch {
    return null;
  }
}

export type WebsitePermissionCopyInput = Pick<
  WebsitePermissionPrompt,
  "origin" | "embeddingOrigin" | "capabilities"
>;

/** Explicit warning shown before a page may use this computer's devices. */
export function websitePermissionCopy(input: WebsitePermissionCopyInput): {
  message: string;
  detail: string;
} {
  const microphone = input.capabilities.includes("microphone");
  const camera = input.capabilities.includes("camera");
  const notifications = input.capabilities.includes("notifications");
  const action = notifications
    ? "show notifications"
    : `use your ${input.capabilities
        .filter((capability) => capability !== "notifications")
        .join(" and ")}`;
  const detail: string[] = [];
  if (input.origin !== input.embeddingOrigin) detail.push(`Embedded in ${input.embeddingOrigin}.`);
  if (microphone)
    detail.push(
      "This page will be able to record audio from this computer's microphone while it stays open. Allow it only if you trust this page.",
    );
  if (camera)
    detail.push(
      "This page will be able to use this computer's camera while it stays open. Allow it only if you trust this page.",
    );
  if (notifications) detail.push("This page will be able to show notifications.");
  detail.push("Access lasts until the page navigates or the preview closes.");
  return { message: `${input.origin} wants to ${action}`, detail: detail.join("\n\n") };
}

async function askPermission(input: WebsitePermissionPrompt): Promise<boolean> {
  const copy = websitePermissionCopy(input);
  const options: Electron.MessageBoxOptions = {
    type: "question",
    title: "Website permission",
    message: copy.message,
    detail: copy.detail,
    buttons: ["Don't allow", "Allow"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  };
  const parent = BrowserWindow.fromWebContents(input.contents.hostWebContents ?? input.contents);
  const result = await withNativeApproval(() =>
    parent && !parent.isDestroyed()
      ? dialog.showMessageBox(parent, options)
      : dialog.showMessageBox(options),
  );
  return result.response === 1;
}

export interface DocumentPermissionHandlers {
  check: NonNullable<Parameters<Session["setPermissionCheckHandler"]>[0]>;
  request: NonNullable<Parameters<Session["setPermissionRequestHandler"]>[0]>;
  dispose(): void;
}

interface PageState {
  epoch: number;
  granted: Set<string>;
  denied: Set<string>;
  promptActive: boolean;
  pending: Map<string, Array<(allow: boolean) => void>>;
  dispose(): void;
}

const installed = new WeakMap<Session, () => void>();

function requestedCapabilities(permission: string, mediaTypes: string[] | undefined): Capability[] {
  if (permission === "notifications") return ["notifications"];
  if (
    permission !== "media" ||
    !mediaTypes?.length ||
    mediaTypes.some((type) => type !== "video" && type !== "audio")
  )
    return [];
  return [
    ...new Set(
      mediaTypes.map((type) => (type === "video" ? ("camera" as const) : ("microphone" as const))),
    ),
  ];
}

/**
 * Document-scoped consent for one session: deny by default, one prompt at a time, bound to the
 * exact frame and origin, and forgotten on navigation or close. `originOfUrl` names the pages that
 * may ask; websites use the default, an add-on interface passes its own.
 */
export function createDocumentPermissionHandlers(
  profile: Session,
  prompt: (input: WebsitePermissionPrompt) => Promise<boolean>,
  originOfUrl: (url: string | undefined) => string | null = originOf,
): DocumentPermissionHandlers {
  const pages = new Map<WebContents, PageState>();
  let closed = false;
  const stateFor = (contents: WebContents): PageState => {
    const existingPage = pages.get(contents);
    if (existingPage) return existingPage;
    const clear = () => {
      state.epoch++;
      state.granted.clear();
      state.denied.clear();
      for (const callbacks of state.pending.values())
        for (const callback of callbacks) callback(false);
      state.pending.clear();
    };
    const navigation = (_event: unknown, _url: string, sameDocument: boolean) => {
      if (!sameDocument) clear();
    };
    const destroyed = () => {
      state.dispose();
      pages.delete(contents);
    };
    const state: PageState = {
      epoch: 0,
      granted: new Set(),
      denied: new Set(),
      promptActive: false,
      pending: new Map(),
      dispose() {
        clear();
        contents.removeListener("did-start-navigation", navigation);
        contents.removeListener("destroyed", destroyed);
        contents.removeListener("render-process-gone", clear);
      },
    };
    contents.on("did-start-navigation", navigation);
    contents.once("destroyed", destroyed);
    contents.on("render-process-gone", clear);
    pages.set(contents, state);
    return state;
  };
  const contextFor = (
    contents: WebContents | null,
    requestingUrl: string | undefined,
    main: boolean,
  ) => {
    if (closed || !contents || contents.isDestroyed() || contents.session !== profile) return null;
    const origin = originOfUrl(requestingUrl);
    const embeddingOrigin = originOfUrl(contents.getURL());
    if (!origin || !embeddingOrigin) return null;
    // Electron's permission API supplies a URL, not a frame ID. Require a
    // unique live frame, then bind the decision to that exact frame/document.
    const frames = main
      ? [contents.mainFrame]
      : contents.mainFrame.framesInSubtree.filter((frame) => frame !== contents.mainFrame);
    const matches = frames.filter((frame) => !frame.detached && originOfUrl(frame.url) === origin);
    if (matches.length !== 1) return null;
    const frame = matches[0]!;
    const state = stateFor(contents);
    const key = (capability: Capability) =>
      JSON.stringify([embeddingOrigin, origin, frame.processId, frame.routingId, capability]);
    return { contents, origin, embeddingOrigin, frame, state, key };
  };
  const check: DocumentPermissionHandlers["check"] = (
    contents,
    permission,
    requestingOrigin,
    details,
  ) => {
    const context = contextFor(
      contents,
      details.securityOrigin ?? requestingOrigin,
      details.isMainFrame,
    );
    if (!context) return false;
    // Copy buttons in app error overlays use Chromium's sanitized write permission.
    // This grants no clipboard read access or persistent device permission.
    if (permission === "clipboard-sanitized-write") return true;
    const [capability] = requestedCapabilities(
      permission,
      details.mediaType ? [details.mediaType] : undefined,
    );
    return capability !== undefined && context.state.granted.has(context.key(capability));
  };
  const request: DocumentPermissionHandlers["request"] = (
    contents,
    permission,
    callback,
    details,
  ) => {
    const context = contextFor(contents, details.requestingUrl, details.isMainFrame);
    if (permission === "clipboard-sanitized-write") {
      callback(context !== null);
      return;
    }
    const mediaTypes = "mediaTypes" in details ? details.mediaTypes : undefined;
    const capabilities = requestedCapabilities(permission, mediaTypes);
    if (!context || capabilities.length === 0) {
      callback(false);
      return;
    }
    const { state, frame, key } = context;
    if (capabilities.some((capability) => state.denied.has(key(capability)))) {
      callback(false);
      return;
    }
    if (capabilities.every((capability) => state.granted.has(key(capability)))) {
      callback(true);
      return;
    }
    const pendingKey = capabilities.map(key).sort().join("\n");
    const pending = state.pending.get(pendingKey);
    if (pending) {
      pending.push(callback);
      return;
    }
    // A page cannot stack native dialogs. It can request another capability
    // after the current decision, with a fresh explicit action.
    if (state.promptActive) {
      callback(false);
      return;
    }
    const epoch = state.epoch;
    const frameUrl = frame.url;
    const callbacks = [callback];
    state.promptActive = true;
    state.pending.set(pendingKey, callbacks);
    void Promise.resolve()
      .then(() => prompt({ ...context, capabilities }))
      .catch(() => false)
      .then((allow) => {
        state.promptActive = false;
        if (state.pending.get(pendingKey) !== callbacks) return null;
        state.pending.delete(pendingKey);
        const current =
          !closed &&
          !contents.isDestroyed() &&
          !frame.detached &&
          frame.url === frameUrl &&
          state.epoch === epoch;
        const granted = allow && current;
        if (granted) for (const capability of capabilities) state.granted.add(key(capability));
        else if (current) for (const capability of capabilities) state.denied.add(key(capability));
        for (const reply of callbacks) reply(granted);
        return null;
      });
  };
  const dispose = () => {
    if (closed) return;
    closed = true;
    for (const state of pages.values()) state.dispose();
    pages.clear();
  };
  return { check, request, dispose };
}

/** Website sessions never inherit the trusted Amble UI's device permissions. */
export function installWebsitePermissions(
  profile: Session,
  prompt: (input: WebsitePermissionPrompt) => Promise<boolean> = askPermission,
): () => void {
  const existing = installed.get(profile);
  if (existing) return existing;
  const handlers = createDocumentPermissionHandlers(profile, prompt);
  profile.setPermissionCheckHandler(handlers.check);
  profile.setPermissionRequestHandler(handlers.request);
  // Disposing keeps the fail-closed handlers: null would restore Electron's defaults.
  installed.set(profile, handlers.dispose);
  return handlers.dispose;
}
