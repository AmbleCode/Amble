import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { foldLayoutForViewport } from "@/features/app-development/app-preview/device-sizes";
import { renderSplitDisplayFrame } from "./split-display-frame";

const container = document.createElement("div");
container.style.cssText = "padding:16px; background:#fafafa; box-sizing:border-box;";
document.body.append(container);
const root = createRoot(container);

afterEach(() => {
  flushSync(() => root.render(null));
});

function show(width: number, height: number) {
  const layout = foldLayoutForViewport({ mode: "fixed", width, height });
  if (!layout) throw new Error("expected a fold layout");
  flushSync(() =>
    root.render(
      renderSplitDisplayFrame(
        layout,
        {
          display: "flex",
          width,
          height,
          background: "#fff",
          boxShadow: "0 2px 16px rgba(0,0,0,0.25)",
        },
        () => {},
      ),
    ),
  );
  return layout;
}

test("the Surface Duo hinge band sits between the two screens and passes pointer input through", () => {
  const layout = show(1114, 720);
  const frame = document.querySelector<HTMLElement>('[data-testid="split-display-frame"]')!;
  const fold = document.querySelector<HTMLElement>('[data-testid="split-display-fold"]')!;
  const frameBox = frame.getBoundingClientRect();
  const foldBox = fold.getBoundingClientRect();
  expect(foldBox.left - frameBox.left).toBe(layout.hinge.x);
  expect(foldBox.width).toBe(34);
  expect(foldBox.height).toBe(720);
  expect(getComputedStyle(fold).pointerEvents).toBe("none");
  fold.scrollIntoView({ block: "nearest", inline: "center" });
  const visible = fold.getBoundingClientRect();
  const centre = document.elementFromPoint(visible.left + 17, visible.top + 100);
  expect(centre?.getAttribute("data-testid")).toBe("split-display-host");
});

test("the rotated device has a horizontal hinge band", () => {
  show(720, 1114);
  const fold = document.querySelector<HTMLElement>('[data-testid="split-display-fold"]')!;
  expect(fold.getBoundingClientRect().width).toBe(720);
  expect(fold.getBoundingClientRect().height).toBe(34);
});

test("iPhone Duo's continuous display shows a one-pixel crease", () => {
  show(890, 626);
  const fold = document.querySelector<HTMLElement>('[data-testid="split-display-fold"]')!;
  expect(fold.getBoundingClientRect().width).toBe(1);
  expect(fold.getAttribute("aria-label")).toBe("Display fold");
});
