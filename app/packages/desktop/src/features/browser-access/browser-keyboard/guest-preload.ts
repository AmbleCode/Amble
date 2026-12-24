// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { contextBridge, ipcRenderer } from "electron";
import type { BrowserKeyboardPolicy, BrowserShortcutPrefix } from "./policy.js";

const POLICY_CHANNEL = "amble:browser-keyboard-policy";
const POLICY_REQUEST_CHANNEL = "amble:browser-keyboard-policy-request";
const SHORTCUT_INPUT_CHANNEL = "amble:browser-shortcut-input";
// Fixed preview completion predicate only. Main admits registered preview guests.
// Kept inline because sandboxed preloads cannot require local runtime modules.
contextBridge.exposeInMainWorld(
  "__amblePreviewAuthDispatch",
  Object.freeze({
    consume(ticket: unknown) {
      if (typeof ticket !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(ticket))
        return "PREVIEW_AUTH_CHANGED";
      return ipcRenderer.sendSync("amble:preview-auth:dispatch-permit", ticket);
    },
  }),
);

// Chromium advertises SpeechRecognition in Electron, but Electron ships no
// hosted recognition service. Starting it fails with audio-capture/network even
// after microphone consent, and apps that feature-detect it skip the
// getUserMedia recorder that would use this computer's microphone. Remove the
// unusable constructors before page scripts run so previews take the fallback.
try {
  contextBridge.executeInMainWorld({
    func: () => {
      for (const key of ["SpeechRecognition", "webkitSpeechRecognition"]) {
        try {
          delete (window as unknown as Record<string, unknown>)[key];
        } catch {
          /* A non-configurable global keeps the previous behavior. */
        }
      }
    },
    args: [],
  });
} catch {
  /* Older Electron builds do not provide executeInMainWorld. */
}

let browserId: string | null = null;
let policy: BrowserShortcutPrefix[] = [];
let awaitingKeyUp = false;

interface BrowserKeyboardPolicyPayload extends BrowserKeyboardPolicy {
  browserId: string;
}

function matchPolicyPrefix(event: KeyboardEvent): BrowserShortcutPrefix | undefined {
  const editable = isEditableTarget(event.target);
  return policy.find((prefix) => {
    if (
      prefix.alt !== event.altKey ||
      prefix.control !== event.ctrlKey ||
      prefix.meta !== event.metaKey ||
      prefix.shift !== event.shiftKey ||
      (prefix.editable === false && editable) ||
      (prefix.repeat === false && event.repeat)
    ) {
      return false;
    }
    if (prefix.key === undefined) {
      return matchesCode(prefix.code, event.code);
    }
    const eventKey = event.key.toLowerCase();
    if (eventKey === prefix.key) {
      return true;
    }
    if (prefix.shift && prefix.shiftedKey !== undefined && eventKey === prefix.shiftedKey) {
      return true;
    }
    return (prefix.alt || prefix.codeFallback === true) && matchesCode(prefix.code, event.code);
  });
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) {
    return false;
  }
  const element = target as HTMLElement;
  if (element.isContentEditable) {
    return true;
  }
  const tag = element.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

function matchesCode(prefixCode: string, eventCode: string): boolean {
  if (prefixCode !== "Digit") {
    return prefixCode === eventCode;
  }
  return /^(?:Digit|Numpad)[1-9]$/.test(eventCode);
}

function stageShortcutForward(event: KeyboardEvent): void {
  if (!event.isTrusted || event.defaultPrevented || !browserId) {
    return;
  }

  if (awaitingKeyUp && (event.code === "Escape" || event.key === "Escape")) {
    event.preventDefault();
    event.stopPropagation();
    awaitingKeyUp = false;
    ipcRenderer.send(SHORTCUT_INPUT_CHANNEL, {
      alt: event.altKey,
      browserId,
      code: "Escape",
      control: event.ctrlKey,
      key: "Escape",
      meta: event.metaKey,
      repeat: event.repeat,
      shift: event.shiftKey,
    });
    return;
  }

  const matchedPrefix = matchPolicyPrefix(event);
  if (!matchedPrefix) {
    return;
  }

  const shortcutBrowserId = browserId;
  const tracksHoldRelease = matchedPrefix.holdRelease === true;
  window.addEventListener(
    "keydown",
    (completedEvent) => {
      if (completedEvent !== event || completedEvent.defaultPrevented) {
        return;
      }
      completedEvent.preventDefault();
      if (
        tracksHoldRelease &&
        (completedEvent.ctrlKey || completedEvent.altKey || completedEvent.metaKey)
      ) {
        awaitingKeyUp = true;
      }
      ipcRenderer.send(SHORTCUT_INPUT_CHANNEL, {
        alt: completedEvent.altKey,
        browserId: shortcutBrowserId,
        code: completedEvent.code,
        control: completedEvent.ctrlKey,
        key: completedEvent.key,
        meta: completedEvent.metaKey,
        repeat: completedEvent.repeat,
        shift: completedEvent.shiftKey,
      });
    },
    { once: true },
  );
}

function forwardPendingKeyUp(event: KeyboardEvent): void {
  if (!event.isTrusted || !browserId || !awaitingKeyUp) {
    return;
  }
  if (!event.ctrlKey && !event.altKey && !event.metaKey) {
    awaitingKeyUp = false;
  }
  ipcRenderer.send(SHORTCUT_INPUT_CHANNEL, {
    alt: event.altKey,
    browserId,
    code: event.code,
    control: event.ctrlKey,
    key: event.key,
    meta: event.metaKey,
    phase: "up",
    repeat: event.repeat,
    shift: event.shiftKey,
  });
}

window.addEventListener("keydown", stageShortcutForward, { capture: true });
window.addEventListener("keyup", forwardPendingKeyUp, { capture: true });
window.addEventListener("blur", () => {
  awaitingKeyUp = false;
});

ipcRenderer.on(POLICY_CHANNEL, (_event, value: BrowserKeyboardPolicyPayload) => {
  if (!value || typeof value.browserId !== "string" || !Array.isArray(value.prefixes)) {
    return;
  }
  browserId = value.browserId;
  policy = value.prefixes;
});

ipcRenderer.send(POLICY_REQUEST_CHANNEL);
