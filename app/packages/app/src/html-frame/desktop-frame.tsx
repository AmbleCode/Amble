import { forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";

/** Channels the desktop's frame preload uses; main keeps the same names (isolated-frame/index.ts). */
const MESSAGE_CHANNEL = "amble:isolated-frame:message";
const LOADED_CHANNEL = "amble:isolated-frame:loaded";

interface FrameWebview extends HTMLElement {
  send(channel: string, ...args: unknown[]): void;
}

interface IpcMessageEvent extends Event {
  channel: string;
  args: unknown[];
}

export interface DesktopFrameHandle {
  /** Sends JSON text to the document. Dropped while the web view is not yet ready. */
  send(text: string): void;
}

/**
 * Shows an isolated document in a separate web view of the desktop app: its own session, its own
 * proxy, and WebRTC switched off by the main process. The document lives in a frame inside the web
 * view's host page, which passes its messages to this element and back. The page's own
 * `parent.postMessage` still works; its messages reach this element's `onMessage` and nowhere else.
 */
export const DesktopFrame = forwardRef<
  DesktopFrameHandle,
  {
    src: string;
    partition: string;
    testID?: string;
    style: CSSProperties;
    /** Fires when the web view's document has loaded, once per load. */
    onLoad(): void;
    /** A message the page sent, as JSON text. */
    onMessage(text: string): void;
  }
>(function DesktopFrame({ src, partition, testID, style, onLoad, onMessage }, ref) {
  const host = useRef<HTMLDivElement | null>(null);
  const webview = useRef<FrameWebview | null>(null);
  const ready = useRef(false);
  const callbacks = useRef({ onLoad, onMessage });
  callbacks.current = { onLoad, onMessage };

  useImperativeHandle(ref, () => ({
    send: (text) => {
      if (!ready.current) return;
      try {
        webview.current?.send(MESSAGE_CHANNEL, text);
      } catch {
        // The web view went away between the check and the call.
      }
    },
  }));

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    // The session must be named before the address is set, or the first load happens in the wrong one.
    const element = document.createElement("webview") as FrameWebview;
    element.setAttribute("partition", partition);
    element.style.cssText = "display:flex;flex:1;width:100%;height:100%;border:0;";
    element.addEventListener("dom-ready", () => {
      ready.current = true;
    });
    element.addEventListener("ipc-message", (event) => {
      const { channel, args } = event as IpcMessageEvent;
      if (channel === LOADED_CHANNEL) callbacks.current.onLoad();
      else if (channel === MESSAGE_CHANNEL && typeof args[0] === "string") {
        callbacks.current.onMessage(args[0]);
      }
    });
    element.setAttribute("src", src);
    webview.current = element;
    container.append(element);
    return () => {
      ready.current = false;
      webview.current = null;
      element.remove();
    };
  }, [src, partition]);

  return <div ref={host} data-testid={testID} style={{ display: "flex", ...style }} />;
});
