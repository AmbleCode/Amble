import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  isValidNativeClipboardText,
  type NativeClipboardResult,
} from "@getpaseo/protocol/whole-desktop";

function writeFeedback(result: NativeClipboardResult): string {
  if (result.status === "written")
    return "Text sent to the computer clipboard. Paste it in the remote app.";
  if (result.status === "denied" && ["STREAM_UNAVAILABLE", "STREAM_REVOKED"].includes(result.code))
    return "Clipboard result is unknown. Check the computer clipboard before sending again.";
  return "Clipboard access ended or is unavailable. Check this device's access.";
}

export interface DesktopClipboardContext {
  client: Pick<DaemonClient, "readDesktopClipboard" | "writeDesktopClipboard">;
  sessionId: string;
  scope: object;
  allowed: boolean;
  control: boolean;
}
export interface DesktopClipboardAdapter {
  readText(): Promise<string>;
  writeText(text: string): Promise<void>;
}

/** Explicit actions only. Session changes cancel delivery without retrying a write. */
export function createDesktopClipboardActions(input: {
  context(): DesktopClipboardContext | null;
  adapter: DesktopClipboardAdapter;
  feedback(message: string): void;
  pending(value: boolean): void;
}) {
  let generation = 0;
  let pending = false;
  const same = (owner: DesktopClipboardContext, epoch: number) => {
    const current = input.context();
    return (
      generation === epoch &&
      current?.allowed === true &&
      current.scope === owner.scope &&
      current.client === owner.client &&
      current.sessionId === owner.sessionId &&
      current.control === owner.control
    );
  };
  const execute = async (direction: "send" | "copy") => {
    const owner = input.context();
    if (pending || !owner?.allowed || (direction === "send" && !owner.control)) return;
    const epoch = generation;
    let writeDispatched = false;
    pending = true;
    input.pending(true);
    try {
      if (direction === "send") {
        const text = await input.adapter.readText();
        if (!same(owner, epoch)) return;
        if (!isValidNativeClipboardText(text)) {
          input.feedback("Use valid plain text up to 64 KiB without null characters.");
          return;
        }
        writeDispatched = true;
        const response = await owner.client.writeDesktopClipboard(owner.sessionId, text);
        if (!same(owner, epoch)) return;
        input.feedback(writeFeedback(response.result));
      } else {
        const response = await owner.client.readDesktopClipboard(owner.sessionId);
        if (!same(owner, epoch)) return;
        if (response.result.status !== "read") {
          input.feedback("Clipboard access ended or is unavailable. Reconnect and try again.");
          return;
        }
        if (!isValidNativeClipboardText(response.result.text)) {
          input.feedback("The remote clipboard does not contain supported plain text.");
          return;
        }
        await input.adapter.writeText(response.result.text);
        if (same(owner, epoch)) input.feedback("Remote clipboard copied to this device.");
      }
    } catch {
      if (same(owner, epoch))
        input.feedback(
          writeDispatched
            ? "Clipboard result is unknown. Check the computer clipboard before sending again."
            : "Clipboard permission denied or unavailable on this device.",
        );
    } finally {
      if (generation === epoch) {
        pending = false;
        input.pending(false);
      }
    }
  };
  return {
    send: () => execute("send"),
    copy: () => execute("copy"),
    cancel: () => {
      generation++;
      if (pending) input.pending(false);
      pending = false;
    },
  };
}
