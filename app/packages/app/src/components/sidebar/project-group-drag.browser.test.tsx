import React, { useCallback, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";
import { ProjectGroupDragCell, ProjectGroupDragSurface } from "./project-group-drag.web";
import type { ProjectDropPlacement } from "./project-group-drop";
import type { ProjectDragItem } from "./project-group-drag-feedback";

const container = document.createElement("div");
container.style.cssText = "padding:24px;width:320px;background:#fafafa";
document.body.append(container);
const root = createRoot(container);
const drops: [string, string, ProjectDropPlacement][] = [];
const recordDrop = (source: string, target: string, placement: ProjectDropPlacement) => {
  drops.push([source, target, placement]);
};
const rowStyle: React.CSSProperties = { height: 72, marginBottom: 12, background: "#dddddd" };

function Row({
  id,
  name,
  ...group
}: { id: string; name: string } & Pick<ProjectDragItem, "groupId" | "groupLabel">) {
  return (
    <ProjectGroupDragCell id={id} label={name} {...group}>
      {(handle) => (
        <div
          ref={handle.setActivatorNodeRef as React.Ref<HTMLDivElement>}
          {...(handle.listeners as React.HTMLAttributes<HTMLDivElement>)}
          data-testid={`row-${name}`}
          style={rowStyle}
        >
          {name}
        </div>
      )}
    </ProjectGroupDragCell>
  );
}

function Harness() {
  return (
    <ProjectGroupDragSurface onDrop={recordDrop}>
      <Row id="project:host-a:a" name="Alpha" />
      <Row id="project:host-b:b" name="Beta" />
      <Row id="group:g1" name="Group" />
    </ProjectGroupDragSurface>
  );
}

function ReorderingHarness() {
  const [items, setItems] = useState(["Alpha", "Beta", "Group"]);
  const handleDrop = useCallback(
    (source: string, target: string, placement: ProjectDropPlacement) => {
      recordDrop(source, target, placement);
      setItems(["Beta", "Alpha", "Group"]);
    },
    [],
  );
  const ids: Record<string, string> = {
    Alpha: "project:host-a:a",
    Beta: "project:host-b:b",
    Group: "group:g1",
  };
  return (
    <ProjectGroupDragSurface onDrop={handleDrop}>
      {items.map((name) => (
        <Row key={name} id={ids[name]!} name={name} />
      ))}
    </ProjectGroupDragSurface>
  );
}

function eventAt(type: string, x: number, y: number, buttons = 1) {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
    button: 0,
    buttons,
  });
}

function center(element: Element) {
  const rect = element.getBoundingClientRect();
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
}

async function frame() {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

async function dragTo(target: Element, targetOffsetY: number) {
  const source = page.getByTestId("row-Alpha").element();
  const from = center(source);
  const targetRect = target.getBoundingClientRect();
  const to = { x: targetRect.x + targetRect.width / 2, y: targetRect.y + targetOffsetY };
  source.dispatchEvent(eventAt("mousedown", from.x, from.y));
  await frame();
  document.dispatchEvent(eventAt("mousemove", from.x + 20, from.y));
  await frame();
  document.dispatchEvent(eventAt("mousemove", to.x, to.y));
  await frame();
  return () => document.dispatchEvent(eventAt("mouseup", to.x, to.y, 0));
}

afterEach(() => {
  flushSync(() => root.render(null));
  drops.length = 0;
  vi.restoreAllMocks();
});
afterAll(() => {
  root.unmount();
  container.remove();
});

test("edge drop reorders immediately without creating a group", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  const release = await dragTo(page.getByTestId("row-Beta").element(), 5);
  const target = page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element();
  expect(target.dataset.dropPlacement).toBe("before");
  expect(target.dataset.dropReady).toBe("true");
  await expect.element(page.getByText("Move above", { exact: true })).toBeVisible();
  expect(page.getByTestId("sidebar-project-drop-project:host-b:b").element().textContent).toContain(
    "Beta",
  );
  release();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "before"]]),
  );
});

test("drag stays within the panel horizontally and can still reorder after returning", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  const source = page.getByTestId("row-Alpha").element();
  const cell = page.getByTestId("sidebar-project-drag-cell-project:host-a:a").element();
  const bounds = cell.parentElement!.getBoundingClientRect();
  const from = center(source);
  source.dispatchEvent(eventAt("mousedown", from.x, from.y));
  await frame();
  document.dispatchEvent(eventAt("mousemove", from.x + 20, from.y));
  await frame();
  for (const x of [bounds.right + 400, bounds.left - 400]) {
    document.dispatchEvent(eventAt("mousemove", x, from.y + 20));
    await frame();
    const moved = cell.getBoundingClientRect();
    expect(moved.left).toBeGreaterThanOrEqual(bounds.left - 1);
    expect(moved.right).toBeLessThanOrEqual(bounds.right + 1);
    expect(moved.top).toBeGreaterThan(from.y - moved.height / 2);
  }
  const target = page.getByTestId("row-Beta").element().getBoundingClientRect();
  const x = target.left + target.width / 2;
  const y = target.top + 5;
  document.dispatchEvent(eventAt("mousemove", x, y));
  await frame();
  document.dispatchEvent(eventAt("mouseup", x, y, 0));
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "before"]]),
  );
});

test("center drop requires a hover hold before grouping", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  const target = page.getByTestId("row-Beta").element();
  const firstRelease = await dragTo(target, target.getBoundingClientRect().height / 2);
  expect(
    page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element().dataset.dropReady,
  ).toBe("false");
  await expect.element(page.getByText("Hold to create group", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Alpha + Beta", { exact: true })).toBeVisible();
  firstRelease();
  await frame();
  expect(drops).toEqual([]);
  const secondRelease = await dragTo(target, target.getBoundingClientRect().height / 2);
  await vi.waitFor(() =>
    expect(
      page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element().dataset.dropReady,
    ).toBe("true"),
  );
  await expect.element(page.getByText("Release to create group", { exact: true })).toBeVisible();
  secondRelease();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "center"]]),
  );
});

test("a member target names its existing group instead of offering a new group", async () => {
  await page.viewport(390, 700);
  flushSync(() =>
    root.render(
      <ProjectGroupDragSurface onDrop={recordDrop}>
        <Row id="project:host-a:a" name="Alpha" />
        <Row id="project:host-b:b" name="Beta" groupId="reviews" groupLabel="Reviews" />
      </ProjectGroupDragSurface>,
    ),
  );
  await frame();
  const target = page.getByTestId("row-Beta").element();
  const release = await dragTo(target, target.getBoundingClientRect().height / 2);
  await expect.element(page.getByText("Hold to add to group", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Reviews", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Release to add to group", { exact: true })).toBeVisible();
  release();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "center"]]),
  );
});

test("moving from an armed group center to an edge switches feedback and reorders", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  const target = page.getByTestId("row-Beta").element();
  await dragTo(target, target.getBoundingClientRect().height / 2);
  await expect.element(page.getByText("Release to create group", { exact: true })).toBeVisible();
  const rect = target.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.bottom - 3;
  document.dispatchEvent(eventAt("mousemove", x, y));
  await frame();
  await expect.element(page.getByText("Move below", { exact: true })).toBeVisible();
  expect(
    page.getByTestId("sidebar-project-drop-project:host-b:b").element().textContent,
  ).not.toContain("create group");
  document.dispatchEvent(eventAt("mouseup", x, y, 0));
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
});

test("same-group centers never offer a grouping action that would do nothing", async () => {
  await page.viewport(900, 600);
  flushSync(() =>
    root.render(
      <ProjectGroupDragSurface onDrop={recordDrop}>
        <Row id="project:host-a:a" name="Alpha" groupId="reviews" groupLabel="Reviews" />
        <Row id="project:host-b:b" name="Beta" groupId="reviews" groupLabel="Reviews" />
      </ProjectGroupDragSurface>,
    ),
  );
  await frame();
  const target = page.getByTestId("row-Beta").element();
  const release = await dragTo(target, target.getBoundingClientRect().height / 2);
  const cell = page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element();
  expect(cell.dataset.dropPlacement).toBe("none");
  release();
  await frame();
  expect(drops).toEqual([]);
});

test("Escape cancels a held group drop without changing state", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  const target = page.getByTestId("row-Group").element();
  const release = await dragTo(target, target.getBoundingClientRect().height / 2);
  await vi.waitFor(() =>
    expect(page.getByTestId("sidebar-project-drag-cell-group:g1").element().dataset.dropReady).toBe(
      "true",
    ),
  );
  await userEvent.keyboard("{Escape}");
  release();
  await frame();
  expect(drops).toEqual([]);
});

test("keyboard users can move a focused project onto another project", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  page.getByTestId("sidebar-project-drag-cell-project:host-a:a").element().focus();
  await userEvent.keyboard(" ");
  expect(
    page.getByTestId("sidebar-project-drag-cell-project:host-a:a").element().dataset.dragActive,
  ).toBe("true");
  for (let step = 0; step < 3; step += 1) await userEvent.keyboard("{ArrowDown}");
  expect(
    page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element().dataset.dropPlacement,
  ).toBe("center");
  await vi.waitFor(() =>
    expect(
      page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element().dataset.dropReady,
    ).toBe("true"),
  );
  await userEvent.keyboard(" ");
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "center"]]),
  );
});

test("keyboard arrow position can choose insertion rather than grouping", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  page.getByTestId("sidebar-project-drag-cell-project:host-a:a").element().focus();
  await userEvent.keyboard(" ");
  for (let step = 0; step < 4; step += 1) await userEvent.keyboard("{ArrowDown}");
  const target = page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element();
  expect(target.dataset.dropPlacement).toBe("after");
  expect(target.dataset.dropReady).toBe("true");
  await expect.element(page.getByText("Move below", { exact: true })).toBeVisible();
  await userEvent.keyboard(" ");
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
});

test("reduced motion settles moved rows without layout animation", async () => {
  await page.viewport(900, 600);
  const originalMatchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const result = originalMatchMedia(query);
    return query === "(prefers-reduced-motion: reduce)" ? { ...result, matches: true } : result;
  });
  const animate = vi.spyOn(Element.prototype, "animate");
  flushSync(() => root.render(<ReorderingHarness />));
  await frame();
  const beta = page.getByTestId("row-Beta").element();
  const release = await dragTo(beta, beta.getBoundingClientRect().height - 5);
  release();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
  expect(animate).not.toHaveBeenCalled();
});

test("moved rows animate to their settled positions when motion is enabled", async () => {
  await page.viewport(900, 600);
  const animate = vi.spyOn(Element.prototype, "animate");
  flushSync(() => root.render(<ReorderingHarness />));
  await frame();
  const beta = page.getByTestId("row-Beta").element();
  const release = await dragTo(beta, beta.getBoundingClientRect().height - 5);
  release();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
  expect(animate).toHaveBeenCalled();
});
