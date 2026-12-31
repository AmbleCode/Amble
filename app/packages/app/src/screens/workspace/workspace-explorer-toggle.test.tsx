// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/** @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { useWorkspaceExplorerControls } from "./workspace-explorer-toggle";

const chrome = vi.hoisted(() => ({ topLeft: false }));

vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock("@/utils/desktop-window", () => ({
  useHasWindowChromeObstruction: () => chrome.topLeft,
}));
vi.mock("@/components/headers/header-toggle-button", () => ({
  HeaderToggleButton: () => null,
}));
vi.mock("@/components/headers/sidebar-close-button", () => ({
  SidebarCloseButton: () => null,
}));

function controls(overrides: Partial<Parameters<typeof useWorkspaceExplorerControls>[0]>) {
  return renderHook(() =>
    useWorkspaceExplorerControls({
      hasWorkspace: true,
      compact: false,
      focusMode: false,
      expanded: false,
      side: "right",
      onToggle: () => {},
      ...overrides,
    }),
  ).result.current;
}

beforeEach(() => {
  chrome.topLeft = false;
});

describe("Explorer toggle placement", () => {
  for (const side of ["left", "right"] as const) {
    for (const topLeft of [false, true]) {
      test(`an open ${side} dock owns the only toggle (traffic lights: ${topLeft})`, () => {
        chrome.topLeft = topLeft;
        const result = controls({ expanded: true, side });
        expect(result.dockAction).not.toBeNull();
        expect(result.headerAction).toBeNull();
        expect(result.compactAction).toBeNull();
      });

      test(`a closed ${side} dock reopens from the header (traffic lights: ${topLeft})`, () => {
        chrome.topLeft = topLeft;
        const result = controls({ side });
        expect(result.dockAction).toBeNull();
        expect(result.headerAction).not.toBeNull();
        expect(result.compactAction).not.toBeNull();
      });
    }
  }

  test("the phone overlay keeps its close button and the header opener", () => {
    const result = controls({ compact: true, expanded: true });
    expect(result.dockAction).not.toBeNull();
    expect(result.headerAction).toBeNull();
    expect(result.compactAction).not.toBeNull();
  });

  test("focus mode draws no dock, so the header keeps the toggle", () => {
    const result = controls({ focusMode: true, expanded: true });
    expect(result.dockAction).toBeNull();
    expect(result.headerAction).not.toBeNull();
  });
});
