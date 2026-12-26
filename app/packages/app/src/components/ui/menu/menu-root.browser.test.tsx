import React from "react";
import { flushSync } from "react-dom";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Text } from "react-native";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { MenuRoot, MenuTrigger } from "./menu-root";
import { MenuSurface } from "./menu-surface";
import { MenuItem } from "./menu-item";
import { RetainedPanelActivity } from "@/components/retained-panel";

describe("menu lifecycle in Chromium", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);
  });
  afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
  });

  function renderMenu(onSelect: () => void, active = true) {
    flushSync(() =>
      root.render(
        <>
          {/* Match the existing menu browser fixtures: exercise presentation and input
            with reduced motion, avoiding the untransformed web keyframe runtime. */}
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <RetainedPanelActivity active={active}>
            <MenuRoot>
              <MenuTrigger accessibilityRole="button" accessibilityLabel="Open test menu">
                <Text>Open menu</Text>
              </MenuTrigger>
              <MenuSurface testID="lifecycle-menu">
                <MenuItem onSelect={onSelect}>Choose item</MenuItem>
              </MenuSurface>
            </MenuRoot>
          </RetainedPanelActivity>
        </>,
      ),
    );
  }

  it("runs web actions immediately and supports closing and reopening", async () => {
    const onSelect = vi.fn();
    renderMenu(onSelect);
    await page.getByRole("button", { name: "Open test menu" }).click();
    await page.getByText("Choose item").click();
    expect(onSelect).toHaveBeenCalledTimes(1);
    await expect.element(page.getByTestId("lifecycle-menu")).not.toBeInTheDocument();
    await page.getByRole("button", { name: "Open test menu" }).click();
    await expect.element(page.getByText("Choose item")).toBeVisible();
  });

  it("removes an inactive owner's portal and keeps it closed on return", async () => {
    const onSelect = vi.fn();
    renderMenu(onSelect);
    await page.getByRole("button", { name: "Open test menu" }).click();
    await expect.element(page.getByText("Choose item")).toBeVisible();
    renderMenu(onSelect, false);
    await expect.element(page.getByTestId("lifecycle-menu")).not.toBeInTheDocument();
    renderMenu(onSelect);
    await expect.element(page.getByTestId("lifecycle-menu")).not.toBeInTheDocument();
    expect(onSelect).not.toHaveBeenCalled();
  });
});
