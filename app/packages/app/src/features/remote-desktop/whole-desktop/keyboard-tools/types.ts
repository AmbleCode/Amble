import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

export type KeyboardToolKeyEvent = Extract<StreamInputEvent, { kind: "key" }> & {
  down: boolean;
};
export type KeyboardToolModifier = "Control" | "Alt" | "Shift" | "Meta";
export interface KeyboardToolsAdmission {
  /** Changes whenever the client, session or source is replaced. */
  generation: string | null;
  connected: boolean;
  controlAllowed: boolean;
  ready: boolean;
}
/** A synchronous queue operation. false means nothing was sent; throws are uncertain. */
export type KeyboardToolSender = (
  event: KeyboardToolKeyEvent,
  generation: string,
) => void | boolean;

export interface DesktopKeyboardToolsProps {
  visible: boolean;
  admission: KeyboardToolsAdmission;
  /** Read the current host/viewer admission, including live and input readiness. */
  getAdmission: () => KeyboardToolsAdmission;
  /** Bind the original client/session. Owned key-ups may follow lost admission. */
  sendKey: KeyboardToolSender;
  /** Seeds the local editing choice per generation; absent metadata starts with labelled Ctrl chords. */
  shortcutModifier?: "Control" | "Meta";
  onError?: (error: unknown) => void;
}
