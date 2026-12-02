import React from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { View } from "react-native";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { LauncherDragCell, LauncherDragSurface } from "./drag.web";
import { UNGROUP_CELL_ID } from "./drag.types";

const container = document.createElement("div");
container.style.cssText = "padding:24px; width:520px; background:#fafafa;";
document.body.append(container);
const root = createRoot(container);
const rowStyle = { flexDirection: "row", gap: 12, width: 420 } as const;
const cellStyle = { height: 80, backgroundColor: "#dddddd" } as const;
const noDrop = () => {};
const drops: [string, string][] = [];
const recordDrop = (source: string, target: string) => {
  drops.push([source, target]);
};

function Harness({
  onDrop,
  draggableSecond = true,
  ungroupTarget = false,
  hoverHoldMs = 0,
  surfaceDisabled = false,
}: {
  onDrop(sourceId: string, targetId: string): void;
  draggableSecond?: boolean;
  ungroupTarget?: boolean;
  hoverHoldMs?: number;
  surfaceDisabled?: boolean;
}) {
  return (
    <LauncherDragSurface onDrop={onDrop} hoverHoldMs={hoverHoldMs} disabled={surfaceDisabled}>
      <View style={rowStyle}>
        <LauncherDragCell id="project:a">
          <View testID="cell-a" style={cellStyle} />
        </LauncherDragCell>
        <LauncherDragCell id="project:b" draggable={draggableSecond}>
          <View testID="cell-b" style={cellStyle} />
        </LauncherDragCell>
      </View>
      {ungroupTarget ? (
        <LauncherDragCell id={UNGROUP_CELL_ID} draggable={false}>
          <View testID="ungroup-target" style={cellStyle} />
        </LauncherDragCell>
      ) : null}
    </LauncherDragSurface>
  );
}

function mouseAt(type: string, x: number, y: number, buttons = 1) {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons,
  });
}

function cellCenter(element: Element) {
  const box = element.getBoundingClientRect();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

async function settle() {
  await nextFrame();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await nextFrame();
}

/**
 * dnd-kit commits the activation move before it records pointer movement, so the
 * drag needs a frame between events, exactly as a real pointer produces them.
 */
async function startMouseDrag(source: Element, target: Element) {
  const from = cellCenter(source);
  const to = cellCenter(target);
  source.dispatchEvent(mouseAt("mousedown", from.x, from.y));
  await nextFrame();
  document.dispatchEvent(mouseAt("mousemove", from.x + 20, from.y));
  await nextFrame();
  document.dispatchEvent(mouseAt("mousemove", to.x, to.y));
  await nextFrame();
  return () => {
    document.dispatchEvent(mouseAt("mouseup", to.x, to.y, 0));
  };
}

afterEach(() => {
  flushSync(() => root.render(null));
  drops.length = 0;
});
afterAll(() => {
  root.unmount();
  container.remove();
});

test("a mouse drag from one project cell onto another reports the drop", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness onDrop={recordDrop} />));
  await settle();
  const release = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("cell-b").element(),
  );
  await expect.element(page.getByTestId("launcher-drop-project:b")).toBeVisible();
  release();
  await vi.waitFor(() => expect(drops).toEqual([["project:a", "project:b"]]));
});

test("a drop-target cell highlights while a drag hovers it", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness onDrop={noDrop} />));
  await settle();
  const release = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("cell-b").element(),
  );
  await expect.element(page.getByTestId("launcher-drop-project:b")).toBeVisible();
  release();
  await vi.waitFor(() =>
    expect(page.getByTestId("launcher-drop-project:b").elements()).toHaveLength(0),
  );
});

test("a drop target that is not draggable still receives a project", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness draggableSecond={false} onDrop={recordDrop} />));
  await settle();
  const release = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("cell-b").element(),
  );
  await expect.element(page.getByTestId("launcher-drop-project:b")).toBeVisible();
  release();
  await vi.waitFor(() => expect(drops).toEqual([["project:a", "project:b"]]));
});

test("a folder member can be dragged onto the visible ungroup target", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness ungroupTarget onDrop={recordDrop} />));
  await settle();
  const release = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("ungroup-target").element(),
  );
  await expect.element(page.getByTestId(`launcher-drop-${UNGROUP_CELL_ID}`)).toBeVisible();
  release();
  await vi.waitFor(() => expect(drops).toEqual([["project:a", UNGROUP_CELL_ID]]));
});

test("quick launcher requires a short hold before a project becomes a group target", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness onDrop={recordDrop} hoverHoldMs={360} />));
  await settle();
  const firstRelease = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("cell-b").element(),
  );
  expect(page.getByTestId("cell-b").element().parentElement?.dataset.dropReady).toBe("false");
  firstRelease();
  await settle();
  expect(drops).toEqual([]);

  const secondRelease = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("cell-b").element(),
  );
  await vi.waitFor(() =>
    expect(page.getByTestId("cell-b").element().parentElement?.dataset.dropReady).toBe("true"),
  );
  secondRelease();
  await vi.waitFor(() => expect(drops).toEqual([["project:a", "project:b"]]));
});

test("disabled launcher surface does not start a project drag", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness surfaceDisabled onDrop={recordDrop} />));
  await settle();
  const release = await startMouseDrag(
    page.getByTestId("cell-a").element(),
    page.getByTestId("cell-b").element(),
  );
  release();
  await settle();
  expect(drops).toEqual([]);
  expect(page.getByTestId("launcher-drop-project:b").elements()).toHaveLength(0);
});
