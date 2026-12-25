/** @vitest-environment jsdom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MermaidIframeRuntime } from "./iframe-runtime.web";
import type { MermaidRenderRequest } from "./render-model";

const { loadHtml } = vi.hoisted(() => ({ loadHtml: vi.fn<() => Promise<string>>() }));
vi.mock("./runtime-html", () => ({ loadMermaidRuntimeHtml: loadHtml }));

function deferred() {
  let resolve!: (html: string) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<string>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

const first: MermaidRenderRequest = {
  revision: 1,
  source: "flowchart LR\nStart --> Middle\n",
  colorScheme: "dark",
};
const latest: MermaidRenderRequest = {
  revision: 2,
  source: `${first.source}Middle --> Ship`,
  colorScheme: "light",
};

function receive(source: Window | null, data: unknown) {
  act(() => window.dispatchEvent(new MessageEvent("message", { source, data })));
}

beforeEach(() => {
  loadHtml.mockReset();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Mermaid iframe payload lifecycle", () => {
  it("waits for the payload, ignores unrelated messages, and retains queued revisions and theme", async () => {
    const payload = deferred();
    loadHtml.mockReturnValue(payload.promise);
    const onRendered = vi.fn();
    const onRenderFailed = vi.fn();
    const view = render(
      <MermaidIframeRuntime
        request={first}
        onRendered={onRendered}
        onRenderFailed={onRenderFailed}
      />,
    );
    expect(view.container.querySelector("iframe")).toBeNull();
    receive(null, { type: "renderError", revision: 1 });
    expect(onRenderFailed).not.toHaveBeenCalled();
    view.rerender(
      <MermaidIframeRuntime
        request={latest}
        onRendered={onRendered}
        onRenderFailed={onRenderFailed}
      />,
    );
    await act(async () => payload.resolve("<html>bundled runtime</html>"));
    const frame = view.container.querySelector("iframe")!;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.hasAttribute("inert")).toBe(true);
    expect(frame.srcdoc).toBe("<html>bundled runtime</html>");
    const post = vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation(() => {});
    receive(window, { type: "bridgeReady" });
    expect(post).not.toHaveBeenCalled();
    receive(frame.contentWindow, { type: "bridgeReady" });
    expect(post).toHaveBeenLastCalledWith(
      { ...first, type: "render", interactive: false, thinGanttLabels: true },
      "*",
    );
    receive(frame.contentWindow, { ...first, type: "rendered", height: 80, width: 160 });
    expect(post).toHaveBeenLastCalledWith(
      { ...latest, type: "render", interactive: false, thinGanttLabels: true },
      "*",
    );
    expect(onRendered).toHaveBeenCalledTimes(1);
    expect(loadHtml).toHaveBeenCalledTimes(1);
  });

  it("retries a failed payload without failing a newer diagram revision", async () => {
    const payload = deferred();
    loadHtml.mockReturnValueOnce(payload.promise).mockResolvedValue("<html>retried runtime</html>");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onRendered = vi.fn();
    const onRenderFailed = vi.fn();
    const onLoadFailed = vi.fn();
    const view = render(
      <MermaidIframeRuntime
        request={first}
        onRendered={onRendered}
        onRenderFailed={onRenderFailed}
        onLoadFailed={onLoadFailed}
      />,
    );
    view.rerender(
      <MermaidIframeRuntime
        request={latest}
        onRendered={onRendered}
        onRenderFailed={onRenderFailed}
        onLoadFailed={onLoadFailed}
      />,
    );
    await act(async () => payload.reject(new Error("Chunk unavailable")));
    expect(onLoadFailed).toHaveBeenCalledOnce();
    expect(onRenderFailed).not.toHaveBeenCalled();
    expect(view.container.querySelector("iframe")).toBeNull();
    view.rerender(
      <MermaidIframeRuntime
        request={latest}
        onRendered={onRendered}
        onRenderFailed={onRenderFailed}
        onLoadFailed={onLoadFailed}
        loadAttempt={1}
      />,
    );
    await act(async () => {});
    expect(loadHtml).toHaveBeenCalledTimes(2);
    const frame = view.container.querySelector("iframe")!;
    const post = vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation(() => {});
    receive(frame.contentWindow, { type: "bridgeReady" });
    receive(frame.contentWindow, { type: "renderError", revision: 1 });
    expect(post).toHaveBeenLastCalledWith(
      { ...latest, type: "render", interactive: false, thinGanttLabels: true },
      "*",
    );
    receive(frame.contentWindow, { ...latest, type: "rendered", height: 80, width: 160 });
    expect(onRendered).toHaveBeenCalledWith({
      ...latest,
      type: "rendered",
      height: 80,
      width: 160,
    });
  });

  it.each(["resolve", "reject"] as const)("ignores a late %s after unmount", async (result) => {
    const payload = deferred();
    loadHtml.mockReturnValue(payload.promise);
    const onLoadFailed = vi.fn();
    const onRenderFailed = vi.fn();
    const view = render(
      <MermaidIframeRuntime
        request={first}
        onRendered={vi.fn()}
        onRenderFailed={onRenderFailed}
        onLoadFailed={onLoadFailed}
      />,
    );
    view.unmount();
    await act(async () => {
      if (result === "resolve") payload.resolve("<html>disposed runtime</html>");
      else payload.reject(new Error("Disposed failure"));
    });
    expect(onLoadFailed).not.toHaveBeenCalled();
    expect(onRenderFailed).not.toHaveBeenCalled();
    expect(view.container.querySelector("iframe")).toBeNull();
  });
});
