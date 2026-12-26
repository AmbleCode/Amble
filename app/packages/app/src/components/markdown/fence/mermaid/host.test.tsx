/** @vitest-environment jsdom */
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MermaidFenceHost } from "./host.web";

const { loadHtml } = vi.hoisted(() => ({ loadHtml: vi.fn<() => Promise<string>>() }));
vi.mock("./runtime-html", () => ({ loadMermaidRuntimeHtml: loadHtml }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/components/highlighted-code-block", () => ({
  HighlightedCodeBlock: ({ code }: { code: string }) => <pre>{code}</pre>,
}));
vi.mock("@/components/zoomable-viewport", () => ({
  ZoomableViewport: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("./fullscreen-viewer.web", () => ({ MermaidFullscreenViewer: () => null }));
const styles = {};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// The host holds the diagram back until its column has a measured width (Gantt charts size
// themselves from the iframe width), and jsdom lays nothing out, so report one.
function measureEveryElementAt(width: number) {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: (entries: { target: Element }[]) => void) {}
      observe(target: Element) {
        this.callback([{ target }]);
      }
      unobserve() {}
      disconnect() {}
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(width);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(240);
}

// React Native Web reports a measured layout from a timer, so let one tick pass.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

it("keeps source available after a payload failure and lets Retry render the current diagram", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  measureEveryElementAt(600);
  loadHtml
    .mockRejectedValueOnce(new Error("Chunk unavailable"))
    .mockResolvedValue("<html>runtime</html>");
  const first = "flowchart LR\nStart --> Middle";
  const latest = `${first}\nMiddle --> Ship`;
  const view = render(
    <MermaidFenceHost code={first} phase="complete" inheritedStyles={styles} textStyle={styles} />,
  );
  await settle();
  expect(view.container.querySelector("pre")?.textContent).toBe(first);
  expect(view.container.querySelector("iframe")).toBeNull();
  const retry = view.getByRole("button", { name: "common.actions.retry" });

  view.rerender(
    <MermaidFenceHost code={latest} phase="complete" inheritedStyles={styles} textStyle={styles} />,
  );
  fireEvent.click(retry);
  await settle();
  expect(loadHtml).toHaveBeenCalledTimes(2);
  expect(view.queryByRole("button", { name: "common.actions.retry" })).toBeNull();
  const frame = view.container.querySelector("iframe")!;
  const post = vi.spyOn(frame.contentWindow!, "postMessage").mockImplementation(() => {});
  const receive = (data: unknown) =>
    act(() =>
      window.dispatchEvent(
        new MessageEvent("message", {
          source: frame.contentWindow,
          data,
        }),
      ),
    );
  receive({ type: "bridgeReady" });
  expect(post).toHaveBeenLastCalledWith(expect.objectContaining({ source: latest }), "*");
  const request = post.mock.calls.at(-1)![0];
  receive({ ...request, type: "rendered", height: 100, width: 200 });
  expect(view.container.querySelector("pre")).toBeNull();
});
