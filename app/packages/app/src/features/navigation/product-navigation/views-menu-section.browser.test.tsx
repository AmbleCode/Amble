import React from "react";
import { flushSync } from "react-dom";
import type { Root } from "react-dom/client";
import { createRegistriesRoot } from "@/core-actions/testing";
import { Text } from "react-native";
import { ReduceMotion, ReducedMotionConfig } from "react-native-reanimated";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useWorkspaceViewActions, type WorkspaceViewActions } from "./view-actions-store";
import { WorkspaceOpenAppMenuItem } from "./views-menu-section";

function actions(overrides: Partial<WorkspaceViewActions> = {}): WorkspaceViewActions {
  return {
    selected: null,
    hasWorkspace: true,
    hasAppTarget: true,
    openingApp: false,
    opensDesktop: false,
    openApp: vi.fn(),
    hasNativePreview: true,
    openNativePreview: vi.fn(),
    ...overrides,
  };
}

describe("Open app or desktop menu row", () => {
  let root: Root;
  let container: HTMLDivElement;
  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRegistriesRoot(container);
    useWorkspaceViewActions.setState({ actions: null, targetPickerOpen: false });
  });
  afterEach(() => {
    flushSync(() => root.unmount());
    container.remove();
  });

  function renderMenu() {
    flushSync(() =>
      root.render(
        <>
          <ReducedMotionConfig mode={ReduceMotion.Always} />
          <DropdownMenu>
            <DropdownMenuTrigger accessibilityRole="button" accessibilityLabel="Open play menu">
              <Text>Play</Text>
            </DropdownMenuTrigger>
            <DropdownMenuContent testID="views-menu" minWidth={240}>
              <WorkspaceOpenAppMenuItem />
              <Text>Scripts follow</Text>
            </DropdownMenuContent>
          </DropdownMenu>
        </>,
      ),
    );
  }

  it("renders nothing until the views host has published a workspace", async () => {
    renderMenu();
    await page.getByRole("button", { name: "Open play menu" }).click();
    await expect.element(page.getByText("Scripts follow")).toBeVisible();
    expect(document.body.textContent).not.toContain("Open app or desktop");
  });

  it("shows one row that opens the destination sheet", async () => {
    useWorkspaceViewActions.getState().publish(actions());
    renderMenu();
    await page.getByRole("button", { name: "Open play menu" }).click();
    await expect.element(page.getByText("Open app or desktop")).toBeVisible();
    expect(document.body.textContent).not.toContain("Native Preview");
    expect(document.body.textContent).not.toContain("Remote Desktop");

    await page.getByTestId("workspace-open-app").click();
    expect(useWorkspaceViewActions.getState().targetPickerOpen).toBe(true);
  });

  it("disables the row when the destination cannot open", async () => {
    useWorkspaceViewActions.getState().publish(actions({ hasAppTarget: false }));
    renderMenu();
    await page.getByRole("button", { name: "Open play menu" }).click();
    await expect
      .element(page.getByTestId("workspace-open-app"))
      .toHaveAttribute("aria-disabled", "true");
  });
});
