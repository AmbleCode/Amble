// @vitest-environment jsdom
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HtmlFrame } from "./index.web";
import type { HtmlFrameHandle } from "./types";

const bridge = vi.hoisted(() => ({
  documents: [] as string[],
  create: undefined as unknown as (
    html: string,
    options?: { network?: boolean },
  ) => Promise<{ url: string; partition: string } | null>,
  release: vi.fn(async (_url: string) => {}),
}));
vi.mock("@/desktop/host", () => {
  // One object: the hook's effect depends on it, and a new one each render would loop.
  const host = {
    isolatedFrame: {
      create: (html: string, options?: { network?: boolean }) => bridge.create(html, options),
      release: (url: string) => bridge.release(url),
    },
  };
  return { getDesktopHost: () => host };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const MESSAGE = "amble:isolated-frame:message";
const LOADED = "amble:isolated-frame:loaded";

bridge.create = async (html) => {
  bridge.documents.push(html);
  return { url: "amble://app/isolated-frame-host/one", partition: "closed-session" };
};

const ipc = (view: Element, channel: string, ...args: unknown[]) =>
  view.dispatchEvent(Object.assign(new Event("ipc-message"), { channel, args }));
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function mount(props: Record<string, unknown> = {}) {
  const container = document.createElement("div");
  document.body.append(container);
  const handle = createRef<HtmlFrameHandle>();
  const root = createRoot(container);
  const callbacks = { onLoad: vi.fn(), onMessage: vi.fn(), onError: vi.fn() };
  await act(async () =>
    root.render(<HtmlFrame ref={handle} html="<p>hello</p>" {...callbacks} {...props} />),
  );
  await act(async () => wait(0));
  const view = container.querySelector("webview");
  return {
    root,
    container,
    handle,
    view: view as (Element & { send?: unknown }) | null,
    ...callbacks,
  };
}

afterEach(() => {
  bridge.documents.length = 0;
  document.body.innerHTML = "";
});

describe("HtmlFrame in the desktop app", () => {
  it("shows the document in the isolated web view, not in an iframe of the app's page", async () => {
    const { view, container } = await mount();
    expect(view?.getAttribute("partition")).toBe("closed-session");
    expect(view?.getAttribute("src")).toBe("amble://app/isolated-frame-host/one");
    expect(container.querySelector("iframe")).toBeNull();
    expect(bridge.documents).toHaveLength(1);
  });

  it("carries the ready handshake, page messages and host messages through the web view", async () => {
    const { view, handle, onLoad, onMessage } = await mount();
    const realToken = /var TOKEN = "([^"]+)"/u.exec(bridge.documents[0]!)?.[1];
    expect(realToken).toBeTruthy();
    const send = vi.fn();
    Object.assign(view!, { send });
    view!.dispatchEvent(new Event("dom-ready"));

    // Held until the page has proved it is this document.
    handle.current?.postMessage({ early: true });
    expect(send).not.toHaveBeenCalled();
    await act(async () => ipc(view!, LOADED));
    await act(async () =>
      ipc(
        view!,
        MESSAGE,
        JSON.stringify({ __ambleHtmlFrame: { type: "ready", token: realToken } }),
      ),
    );
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(MESSAGE, '{"early":true}');

    handle.current?.postMessage({ later: 1 });
    expect(send).toHaveBeenLastCalledWith(MESSAGE, '{"later":1}');
    await act(async () => ipc(view!, MESSAGE, JSON.stringify({ fromPage: 2 })));
    expect(onMessage).toHaveBeenCalledWith({ fromPage: 2 });
  });

  it("refuses a page that never proves itself or loads twice, and replaces it with a blank frame", async () => {
    const first = await mount();
    await act(async () => ipc(first.view!, LOADED));
    await act(async () => wait(120));
    expect(first.onError).toHaveBeenCalledWith(expect.objectContaining({ type: "navigation" }));
    expect(first.container.querySelector("webview")).toBeNull();
    expect(first.container.querySelector("iframe")?.getAttribute("srcdoc")).toContain("<title>");

    const realToken = (document: string) => /var TOKEN = "([^"]+)"/u.exec(document)?.[1];
    const second = await mount();
    await act(async () => ipc(second.view!, LOADED));
    await act(async () =>
      ipc(
        second.view!,
        MESSAGE,
        JSON.stringify({
          __ambleHtmlFrame: { type: "ready", token: realToken(bridge.documents.at(-1)!) },
        }),
      ),
    );
    await act(async () => ipc(second.view!, LOADED));
    expect(second.onError).toHaveBeenCalledWith(expect.objectContaining({ type: "navigation" }));
  });

  it("drops what the page sends that is too large or not JSON, and ignores other channels", async () => {
    const { view, onMessage, onError } = await mount();
    await act(async () => {
      ipc(view!, MESSAGE, "not json");
      ipc(view!, MESSAGE, "x".repeat(4 * 1024 * 1024 + 10));
      ipc(view!, "other", JSON.stringify({ a: 1 }));
    });
    expect(onMessage).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("releases the document when it unmounts", async () => {
    const { root } = await mount();
    await act(async () => root.unmount());
    expect(bridge.release).toHaveBeenCalledWith("amble://app/isolated-frame-host/one");
  });
});
