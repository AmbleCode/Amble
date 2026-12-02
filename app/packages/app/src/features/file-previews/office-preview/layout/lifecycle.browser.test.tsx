import { useCallback, useState } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";
import { ViewportSurface } from "./surface.web";
import { emptyViewport, type ViewportSnapshot } from "./viewport-state";
import { sanitizeLayout } from "./markup";

afterEach(cleanup);
const area = { height: "700px", display: "flex", flexDirection: "column" } as const;
function Harness({ body }: { body: string }) {
  const [viewport, setViewport] = useState(emptyViewport);
  const [enabled, setEnabled] = useState(true);
  const [reported, setReported] = useState({ y: -1, scale: 0 });
  const remember = useCallback((value: ViewportSnapshot, scale: number) => {
    setViewport(value);
    setReported({ y: value.y, scale });
  }, []);
  const jump = useCallback(() => setViewport((value) => ({ ...value, x: 0, y: 600 })), []);
  const zoom = useCallback(() => setViewport((value) => ({ ...value, zoom: 1.5 })), []);
  const toggle = useCallback(() => setEnabled((value) => !value), []);
  return (
    <div style={area}>
      <button type="button" onClick={jump}>
        Go to retained position
      </button>
      <button type="button" onClick={zoom}>
        Zoom without reload
      </button>
      <button type="button" onClick={toggle}>
        Toggle reader
      </button>
      <output data-testid="viewport-position">{viewport.y}</output>
      <output data-testid="viewport-report">
        {reported.y}:{reported.scale}
      </output>
      <ViewportSurface
        body={body}
        width={816}
        enabled={enabled}
        sourceId="browser-owned-document"
        viewport={viewport}
        onChange={remember}
      />
    </div>
  );
}
test("opaque hash-bridged layout retains place across zoom and DOM disposal without permitting document scripts", async () => {
  const root = document.createElement("div");
  root.innerHTML =
    '<div style="height:2400px">Actual authored long document</div><script>parent.__layoutDocumentRan=true</script><a href="https://example.invalid">Inert link</a>';
  const body = sanitizeLayout(root);
  const view = render(<Harness body={body} />);
  await expect.element(page.getByTestId("office-layout")).toBeVisible();
  const frame = view.container.querySelector("iframe")!;
  const html = frame.srcdoc;
  expect(frame.sandbox.contains("allow-same-origin")).toBe(false);
  await expect
    .poll(() => page.getByTestId("viewport-report").element().textContent)
    .not.toContain("-1:0");
  await page.getByRole("button", { name: "Go to retained position" }).click();
  await expect.element(page.getByTestId("viewport-position")).toHaveTextContent("600");
  await page.getByRole("button", { name: "Zoom without reload" }).click();
  await expect.element(page.getByTestId("viewport-report")).toHaveTextContent("600:1.5");
  expect(view.container.querySelector("iframe")).toBe(frame);
  expect(frame.srcdoc).toBe(html);
  await page.getByRole("button", { name: "Toggle reader" }).click();
  await expect.poll(() => view.container.querySelector("iframe")).toBeNull();
  await page.getByRole("button", { name: "Toggle reader" }).click();
  await expect.element(page.getByTestId("office-layout")).toBeVisible();
  await expect.element(page.getByTestId("viewport-position")).toHaveTextContent("600");
  await expect.element(page.getByTestId("viewport-report")).toHaveTextContent("600:1.5");
  expect(view.container.querySelector("iframe")).not.toBe(frame);
  expect("__layoutDocumentRan" in window).toBe(false);
});
