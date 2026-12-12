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

function lineOn(anchorId: string) {
  return document.querySelector<HTMLElement>(
    `[data-testid="sidebar-project-drop-line-${anchorId}"]`,
  );
}

function highlightOn(anchorId: string) {
  return document.querySelector<HTMLElement>(
    `[data-testid="sidebar-project-drop-into-${anchorId}"]`,
  );
}

function indicators() {
  return document.querySelectorAll(
    '[data-testid^="sidebar-project-drop-line-"], [data-testid^="sidebar-project-drop-into-"]',
  );
}

function announcement() {
  return page.getByTestId("sidebar-project-drop-announcement").element().textContent;
}

function cellOf(id: string) {
  return page.getByTestId(`sidebar-project-drag-cell-${id}`).element() as HTMLElement;
}

function GroupHarness() {
  return (
    <ProjectGroupDragSurface onDrop={recordDrop}>
      <Row id="project:host-a:a" name="Alpha" />
      <ProjectGroupDragCell id="group:reviews" label="Reviews">
        {(handle) => (
          <div style={{ paddingBottom: 12 }}>
            <div
              ref={handle.setActivatorNodeRef as React.Ref<HTMLDivElement>}
              data-testid="group-header"
              style={{ height: 36 }}
            >
              Reviews
            </div>
            <div style={{ paddingLeft: 8 }}>
              <Row id="project:host-b:b" name="Beta" groupId="reviews" groupLabel="Reviews" />
              <Row id="project:host-c:c" name="Gamma" groupId="reviews" groupLabel="Reviews" />
            </div>
          </div>
        )}
      </ProjectGroupDragCell>
      <ProjectGroupDragCell id="group:empty" label="Empty">
        {(handle) => (
          <div
            ref={handle.setActivatorNodeRef as React.Ref<HTMLDivElement>}
            {...(handle.listeners as React.HTMLAttributes<HTMLDivElement>)}
            data-testid="row-Empty"
            style={{ height: 36 }}
          >
            Empty
          </div>
        )}
      </ProjectGroupDragCell>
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
  await vi.waitFor(() => expect(target.dataset.dropPlacement).toBe("before"));
  expect(target.dataset.dropReady).toBe("true");
  const line = lineOn("project:host-b:b")!;
  expect(indicators()).toHaveLength(1);
  const lineRect = line.getBoundingClientRect();
  expect(lineRect.height).toBe(2);
  expect(Math.abs(lineRect.top + 1 - target.getBoundingClientRect().top)).toBeLessThanOrEqual(1);
  // The line is the whole hint: no card of text covers the rows.
  expect(line.textContent).toBe("");
  expect(announcement()).toContain("Move above");
  release();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "before"]]),
  );
});

test("the preview stays within the panel horizontally and rows stay put", async () => {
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
  const resting = cell.getBoundingClientRect();
  for (const x of [bounds.right + 400, bounds.left - 400]) {
    document.dispatchEvent(eventAt("mousemove", x, from.y + 20));
    await frame();
    const preview = page.getByTestId("sidebar-project-drag-preview").element();
    const moved = preview.getBoundingClientRect();
    expect(preview.textContent).toBe("Alpha");
    expect(moved.left).toBeGreaterThanOrEqual(bounds.left - 1);
    expect(moved.right).toBeLessThanOrEqual(bounds.right + 1);
    // Above the pointer (20px lower than the row's centre here), so it cannot cover a line.
    expect(moved.bottom).toBeLessThan(from.y + 20);
    expect(cell.getBoundingClientRect()).toEqual(resting);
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
  expect(highlightOn("project:host-b:b")).not.toBeNull();
  expect(lineOn("project:host-b:b")).toBeNull();
  expect(announcement()).toBe("Hold to create group: Alpha + Beta");
  firstRelease();
  await frame();
  expect(drops).toEqual([]);
  const secondRelease = await dragTo(target, target.getBoundingClientRect().height / 2);
  await vi.waitFor(() =>
    expect(
      page.getByTestId("sidebar-project-drag-cell-project:host-b:b").element().dataset.dropReady,
    ).toBe("true"),
  );
  expect(announcement()).toBe("Release to create group: Alpha + Beta");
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
  expect(announcement()).toBe("Hold to add to group: Reviews");
  await vi.waitFor(() => expect(announcement()).toBe("Release to add to group: Reviews"));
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
  await vi.waitFor(() => expect(announcement()).toContain("Release to create group"));
  const rect = target.getBoundingClientRect();
  const x = rect.left + rect.width / 2;
  const y = rect.bottom - 3;
  document.dispatchEvent(eventAt("mousemove", x, y));
  await frame();
  await vi.waitFor(() => expect(lineOn("project:host-b:b")).not.toBeNull());
  expect(highlightOn("project:host-b:b")).toBeNull();
  expect(announcement()).toContain("Move below");
  document.dispatchEvent(eventAt("mouseup", x, y, 0));
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
});

test("same-group rows offer a place in the group, never a grouping action", async () => {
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
  expect(cell.dataset.dropPlacement).toBe("after");
  expect(lineOn("project:host-b:b")).not.toBeNull();
  expect(highlightOn("group:reviews")).toBeNull();
  release();
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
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
  expect(lineOn("project:host-b:b")).not.toBeNull();
  expect(announcement()).toContain("Move below");
  await userEvent.keyboard(" ");
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host-a:a", "project:host-b:b", "after"]]),
  );
});

test("releasing outside every row changes nothing", async () => {
  await page.viewport(900, 600);
  flushSync(() => root.render(<Harness />));
  await frame();
  await dragTo(page.getByTestId("row-Beta").element(), 5);
  expect(indicators()).toHaveLength(1);
  document.dispatchEvent(eventAt("mousemove", 600, 500));
  await frame();
  expect(indicators()).toHaveLength(0);
  document.dispatchEvent(eventAt("mouseup", 600, 500, 0));
  await frame();
  expect(drops).toEqual([]);
  expect(document.querySelector('[data-testid="sidebar-project-drag-preview"]')).toBeNull();
});

test("a line inside a group is indented and one between groups is not", async () => {
  await page.viewport(900, 700);
  flushSync(() => root.render(<GroupHarness />));
  await frame();
  await dragTo(page.getByTestId("row-Beta").element(), 5);
  const inside = lineOn("project:host-b:b")!.getBoundingClientRect();
  const member = cellOf("project:host-b:b").getBoundingClientRect();
  expect(inside.left - member.left).toBeGreaterThanOrEqual(20);
  const group = cellOf("group:reviews").getBoundingClientRect();
  const header = page.getByTestId("group-header").element().getBoundingClientRect();
  document.dispatchEvent(eventAt("mousemove", header.left + header.width / 2, header.bottom - 3));
  await vi.waitFor(() => expect(lineOn("group:reviews")).not.toBeNull());
  const between = lineOn("group:reviews")!.getBoundingClientRect();
  expect(between.left - group.left).toBeLessThan(8);
  expect(inside.left - between.left).toBeGreaterThanOrEqual(20);
  expect(Math.abs(between.top + 1 - group.bottom)).toBeLessThanOrEqual(1);
  expect(indicators()).toHaveLength(1);
});

test("an expanded group highlights as a whole from its header and from a member", async () => {
  await page.viewport(900, 700);
  flushSync(() => root.render(<GroupHarness />));
  await frame();
  const release = await dragTo(page.getByTestId("group-header").element(), 18);
  const group = cellOf("group:reviews").getBoundingClientRect();
  expect(highlightOn("group:reviews")!.getBoundingClientRect().height).toBeCloseTo(group.height, 0);
  const member = page.getByTestId("row-Gamma").element().getBoundingClientRect();
  document.dispatchEvent(
    eventAt("mousemove", member.left + member.width / 2, member.top + member.height / 2),
  );
  await frame();
  await vi.waitFor(() => expect(highlightOn("group:reviews")).not.toBeNull());
  expect(highlightOn("group:reviews")!.getBoundingClientRect().height).toBeCloseTo(group.height, 0);
  expect(indicators()).toHaveLength(1);
  await vi.waitFor(() => expect(announcement()).toBe("Release to add to group: Reviews"));
  release();
});

test("a collapsed or empty group highlights as a drop target", async () => {
  await page.viewport(900, 700);
  flushSync(() => root.render(<GroupHarness />));
  await frame();
  const release = await dragTo(page.getByTestId("row-Empty").element(), 18);
  expect(highlightOn("group:empty")).not.toBeNull();
  await vi.waitFor(() => expect(announcement()).toBe("Release to add to group: Empty"));
  release();
  await vi.waitFor(() => expect(drops).toEqual([["project:host-a:a", "group:empty", "center"]]));
});

test("a dragged group gets a line at the group boundary, never a highlight", async () => {
  await page.viewport(900, 700);
  flushSync(() => root.render(<GroupHarness />));
  await frame();
  const source = page.getByTestId("row-Empty").element();
  const from = center(source);
  const member = page.getByTestId("row-Gamma").element().getBoundingClientRect();
  const x = member.left + member.width / 2;
  const y = member.top + member.height * 0.4;
  source.dispatchEvent(eventAt("mousedown", from.x, from.y));
  await frame();
  document.dispatchEvent(eventAt("mousemove", from.x + 20, from.y));
  await frame();
  document.dispatchEvent(eventAt("mousemove", x, y));
  await frame();
  expect(lineOn("group:reviews")).not.toBeNull();
  expect(indicators()).toHaveLength(1);
  document.dispatchEvent(eventAt("mouseup", x, y, 0));
  await vi.waitFor(() => expect(drops).toEqual([["group:empty", "project:host-c:c", "before"]]));
});

test("the drop position follows the pointer after the list scrolls mid-drag", async () => {
  await page.viewport(900, 600);
  flushSync(() =>
    root.render(
      <div data-testid="scroller" style={{ height: 300, overflow: "auto" }}>
        <ProjectGroupDragSurface onDrop={recordDrop}>
          {["Alpha", "Beta", "Gamma", "Delta", "Epsilon"].map((name) => (
            <Row key={name} id={`project:host:${name}`} name={name} />
          ))}
        </ProjectGroupDragSurface>
      </div>,
    ),
  );
  await frame();
  const source = page.getByTestId("row-Alpha").element();
  const from = center(source);
  source.dispatchEvent(eventAt("mousedown", from.x, from.y));
  await frame();
  document.dispatchEvent(eventAt("mousemove", from.x + 20, from.y));
  await frame();
  page.getByTestId("scroller").element().scrollTop = 40;
  await frame();
  // The middle of the scroller, so edge auto-scroll stays out of it.
  const gamma = page.getByTestId("row-Gamma").element().getBoundingClientRect();
  const x = gamma.left + gamma.width / 2;
  const y = gamma.top + 5;
  document.dispatchEvent(eventAt("mousemove", x, y));
  await vi.waitFor(() => expect(cellOf("project:host:Gamma").dataset.dropPlacement).toBe("before"));
  document.dispatchEvent(eventAt("mouseup", x, y, 0));
  await vi.waitFor(() =>
    expect(drops).toEqual([["project:host:Alpha", "project:host:Gamma", "before"]]),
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
