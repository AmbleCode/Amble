// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import { DesktopFrame, type DesktopFrameHandle } from "./desktop-frame";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MESSAGE = "amble:isolated-frame:message";
const LOADED = "amble:isolated-frame:loaded";

async function mount(props: { src?: string; partition?: string } = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const handle = createRef<DesktopFrameHandle>();
  const onLoad = vi.fn();
  const onMessage = vi.fn();
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <DesktopFrame
        ref={handle}
        src={props.src ?? "amble://app/isolated-frame-host/one"}
        partition={props.partition ?? "closed-session"}
        style={{}}
        onLoad={onLoad}
        onMessage={onMessage}
      />,
    ),
  );
  const view = container.querySelector("webview") as HTMLElement & { send?: unknown };
  return { root, container, handle, onLoad, onMessage, view };
}

function ipc(view: HTMLElement, channel: string, ...args: unknown[]) {
  const event = Object.assign(new Event("ipc-message"), { channel, args });
  view.dispatchEvent(event);
}

describe("DesktopFrame", () => {
  it("names the session before the address, and sets nothing else the page could widen", async () => {
    const attributes: string[] = [];
    const original = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
      if (this.tagName === "WEBVIEW") attributes.push(name);
      return original.call(this, name, value);
    };
    try {
      const { view } = await mount();
      expect(attributes).toEqual(["partition", "src"]);
      expect(view.getAttribute("partition")).toBe("closed-session");
      expect(view.getAttribute("src")).toBe("amble://app/isolated-frame-host/one");
      expect(view.hasAttribute("allowpopups")).toBe(false);
      expect(view.hasAttribute("nodeintegration")).toBe(false);
      expect(view.hasAttribute("preload")).toBe(false);
    } finally {
      Element.prototype.setAttribute = original;
    }
  });

  it("passes the page's messages and load events up, and nothing from other channels", async () => {
    const { view, onLoad, onMessage } = await mount();
    ipc(view, MESSAGE, '{"a":1}');
    ipc(view, LOADED);
    ipc(view, "something-else", "x");
    ipc(view, MESSAGE, { notText: true });
    expect(onMessage).toHaveBeenCalledTimes(1);
    expect(onMessage).toHaveBeenCalledWith('{"a":1}');
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it("sends to the page only once the web view is ready, and survives a gone web view", async () => {
    const { view, handle } = await mount();
    const send = vi.fn();
    Object.assign(view, { send });
    handle.current?.send('"early"');
    expect(send).not.toHaveBeenCalled();
    view.dispatchEvent(new Event("dom-ready"));
    handle.current?.send('"hello"');
    expect(send).toHaveBeenCalledWith(MESSAGE, '"hello"');
    Object.assign(view, {
      send: () => {
        throw new Error("gone");
      },
    });
    expect(() => handle.current?.send('"late"')).not.toThrow();
  });

  it("removes the web view when it unmounts", async () => {
    const { root, container } = await mount();
    expect(container.querySelector("webview")).not.toBeNull();
    await act(async () => root.unmount());
    expect(container.querySelector("webview")).toBeNull();
  });
});
