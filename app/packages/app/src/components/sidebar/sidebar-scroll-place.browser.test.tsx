import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { View } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SidebarListScroll } from "@/components/sidebar/sidebar-list-scroll";
import {
  SidebarScrollAnchor,
  SidebarScrollOwner,
} from "@/components/sidebar/sidebar-scroll-anchor";
import { getSavedScrollPlace, saveScrollPlace } from "@/components/sidebar/sidebar-scroll-place";

const PROJECTS = Array.from({ length: 30 }, (_, index) => `p${index + 1}`);
const HOST = { display: "flex", flexDirection: "column" } as const;

interface Layout {
  header: number;
  row: number;
  collapsed?: readonly string[];
  hidden?: readonly string[];
}

const WIDE: Layout = { header: 30, row: 36 };
const PHONE: Layout = { header: 44, row: 52 };

function Project({ name, layout }: { name: string; layout: Layout }) {
  const headerStyle = { height: layout.header };
  const rowStyle = { height: layout.row };
  return (
    <>
      <SidebarScrollAnchor id={name}>
        <View style={headerStyle} testID={name} />
      </SidebarScrollAnchor>
      {layout.collapsed?.includes(name) ? null : (
        <SidebarScrollOwner id={name}>
          <SidebarScrollAnchor id={`${name}-main`}>
            <View style={rowStyle} testID={`${name}-main`} />
          </SidebarScrollAnchor>
        </SidebarScrollOwner>
      )}
    </>
  );
}

describe("sidebar list keeps its place", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    saveScrollPlace(null);
    container = document.createElement("div");
    Object.assign(container.style, HOST, { width: "320px", height: "400px" });
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  // A new key is a new list, as a change of layout makes one.
  async function show(key: string | null, layout: Layout = WIDE) {
    await act(async () => {
      root.render(
        key === null ? null : (
          <SidebarListScroll key={key} testID="list">
            {PROJECTS.filter((name) => !layout.hidden?.includes(name)).map((name) => (
              <Project key={name} name={name} layout={layout} />
            ))}
          </SidebarListScroll>
        ),
      );
    });
  }

  const element = (id: string) => container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
  const below = (id: string) =>
    element(id).getBoundingClientRect().top - element("list").getBoundingClientRect().top;

  async function scrollTo(id: string, into = 0) {
    element("list").scrollTop += below(id) + into;
    await expect.poll(() => getSavedScrollPlace()?.id).toBe(id);
  }

  it("returns to the same row in the other layout and back, however often", async () => {
    await show("wide");
    await scrollTo("p9", 15);
    for (let pass = 0; pass < 2; pass += 1) {
      await show(`phone-${pass}`, PHONE);
      await expect.poll(() => Math.round(below("p9"))).toBe(-22);
      await show(`wide-${pass}`, WIDE);
      await expect.poll(() => Math.round(below("p9"))).toBe(-15);
    }
  });

  it("waits while the list is closed and restores once it is opened", async () => {
    await show("wide");
    await scrollTo("p12");
    await show(null);
    await show("phone", PHONE);
    await expect.poll(() => Math.round(below("p12"))).toBe(0);
  });

  it("shows the heading of a folded project and keeps the row for when it opens", async () => {
    await show("wide");
    await scrollTo("p9-main");
    await show("phone", { ...PHONE, collapsed: ["p9"] });
    await expect.poll(() => Math.round(below("p9"))).toBe(0);
    await show("wide-again");
    await expect.poll(() => Math.round(below("p9-main"))).toBe(0);
  });

  it("shows the next project when the anchor is filtered out", async () => {
    await show("wide");
    await scrollTo("p9");
    await show("phone", { ...PHONE, hidden: ["p9"] });
    await expect.poll(() => Math.round(below("p10"))).toBe(0);
  });

  it("does not let a short layout overwrite the place it could not reach", async () => {
    await show("wide");
    await scrollTo("p20");
    // 480px of rows in a 400px list: it scrolls, but not as far as p20.
    await show("short", { header: 8, row: 8 });
    await expect.poll(() => element("list").scrollTop).toBeGreaterThan(0);
    await show("wide-again");
    await expect.poll(() => Math.round(below("p20"))).toBe(0);
  });
});
