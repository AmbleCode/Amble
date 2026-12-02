import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { MermaidIframeRuntime } from "./iframe-runtime.web";
import type { MermaidRenderRequest } from "./render-model";

// Exercise the desktop loader explicitly: the browser test resolver otherwise
// selects the eager web owner, while Metro selects .electron for desktop exports.
vi.mock("./runtime-html", async () => import("./runtime-html.electron"));

afterEach(cleanup);

it("loads the deferred runtime and renders queued content, errors and later theme changes", async () => {
  const onRendered = vi.fn();
  const onRenderFailed = vi.fn();
  const onLoadFailed = vi.fn();
  const first: MermaidRenderRequest = {
    revision: 1,
    source: "flowchart LR\nStart --> Middle\n",
    colorScheme: "dark",
  };
  const latest: MermaidRenderRequest = {
    ...first,
    revision: 2,
    source: `${first.source}Middle --> Ship`,
  };
  const tree = (request: MermaidRenderRequest) => (
    <MermaidIframeRuntime
      request={request}
      onRendered={onRendered}
      onRenderFailed={onRenderFailed}
      onLoadFailed={onLoadFailed}
    />
  );
  const view = render(tree(first));
  view.rerender(tree(latest));
  await vi.waitFor(() => expect(onRendered).toHaveBeenCalledWith(expect.objectContaining(latest)), {
    timeout: 10_000,
  });
  const frame = view.container.querySelector("iframe")!;
  expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
  expect(frame.hasAttribute("inert")).toBe(true);
  expect(onLoadFailed).not.toHaveBeenCalled();

  view.rerender(tree({ ...latest, revision: 3, source: "invalid diagram source" }));
  await vi.waitFor(() => expect(onRenderFailed).toHaveBeenCalledWith(3));
  const recovery: MermaidRenderRequest = {
    revision: 4,
    source: "flowchart TD\nRecovered --> Ready",
    colorScheme: "light",
  };
  view.rerender(tree(recovery));
  await vi.waitFor(
    () => expect(onRendered).toHaveBeenCalledWith(expect.objectContaining(recovery)),
    {
      timeout: 10_000,
    },
  );
  expect(view.container.querySelector("iframe")).toBe(frame);
});
