// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * @vitest-environment jsdom
 */
import React, { createRef, useEffect, useImperativeHandle, useState } from "react";
import { act, cleanup, fireEvent } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { Platform, Text, type View } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MenuRoot, MenuTrigger } from "./menu-root";
import { MenuSurface } from "./menu-surface";
import { MenuItem } from "./menu-item";
import { RetainedPanelActivity } from "@/components/retained-panel";

const presenter = vi.hoisted(() => ({
  mounted: false,
  visible: false,
  dismiss: undefined as (() => void) | undefined,
  sheetProps: undefined as Record<string, unknown> | undefined,
}));
vi.mock("@/constants/platform", () => ({ isWeb: false, isNative: true }));
vi.mock("@/constants/layout", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/layout")>()),
  useIsCompactFormFactor: () => true,
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}));
vi.mock("@gorhom/bottom-sheet", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@gorhom/bottom-sheet")>()),
  BottomSheetModal: React.forwardRef(function Sheet(
    {
      children,
      onDismiss,
      onChange,
      ...sheetProps
    }: {
      children: React.ReactNode;
      onDismiss?: () => void;
      onChange?: (index: number) => void;
      topInset?: number;
      enablePanDownToClose?: boolean;
      enableHandlePanningGesture?: boolean;
      enableContentPanningGesture?: boolean;
    },
    ref,
  ) {
    presenter.sheetProps = sheetProps;
    const [presented, setPresented] = useState(false);
    useEffect(() => {
      presenter.mounted = true;
      return () => {
        presenter.mounted = false;
      };
    }, []);
    useImperativeHandle(
      ref,
      () => ({
        present: () => {
          presenter.visible = true;
          setPresented(true);
          onChange?.(0);
        },
        dismiss: () => {
          presenter.visible = false;
        },
      }),
      [onChange],
    );
    // The real sheet keeps its owner alive through closing animation, then emits
    // index -1 and dismissal. Advancing that boundary is explicit in these tests.
    presenter.dismiss = () => {
      setPresented(false);
      onChange?.(-1);
      onDismiss?.();
    };
    return presented ? children : null;
  }),
}));
vi.mock("react-native", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-native")>()),
  Modal: ({
    visible,
    onDismiss,
    children,
  }: {
    visible: boolean;
    onDismiss?: () => void;
    children: React.ReactNode;
  }) => {
    useEffect(() => {
      presenter.mounted = true;
      return () => {
        presenter.mounted = false;
      };
    }, []);
    presenter.visible = visible;
    presenter.dismiss = onDismiss;
    return visible ? children : null;
  },
}));

const originalPlatform = Platform.OS;
beforeEach(() => {
  vi.stubGlobal("React", React);
  Object.assign(Platform, { OS: "ios" });
});
afterEach(() => {
  cleanup();
  Object.assign(Platform, { OS: originalPlatform });
  vi.unstubAllGlobals();
});

describe("MenuTrigger", () => {
  it("forwards its rendered trigger to callers", () => {
    const triggerRef = createRef<View>();

    render(
      <MenuRoot>
        <MenuTrigger ref={triggerRef} accessibilityLabel="Open menu">
          <Text>Open</Text>
        </MenuTrigger>
      </MenuRoot>,
    );

    expect(triggerRef.current).not.toBeNull();
  });
});

describe("iOS menu presenter lifetime", () => {
  function Menu({
    active = true,
    onSelect,
    sheet = false,
  }: {
    active?: boolean;
    onSelect: () => void;
    sheet?: boolean;
  }) {
    return (
      <RetainedPanelActivity active={active}>
        <MenuRoot defaultOpen compactMode={sheet ? "sheet" : "popover"}>
          <MenuTrigger accessibilityLabel="Open menu">
            <Text>Open</Text>
          </MenuTrigger>
          <MenuSurface>
            <MenuItem onSelect={onSelect}>Choose image</MenuItem>
          </MenuSurface>
        </MenuRoot>
      </RetainedPanelActivity>
    );
  }

  it("keeps a long sheet's handle in the safe area and closes/reopens through native dismissal", () => {
    const onSelect = vi.fn();
    const screen = render(
      <MenuRoot defaultOpen compactMode="sheet">
        <MenuTrigger accessibilityLabel="Open workspace actions">
          <Text>Open</Text>
        </MenuTrigger>
        <MenuSurface sheetTitle="Workspace actions">
          {Array.from({ length: 30 }, (_, index) => (
            <MenuItem key={index} onSelect={onSelect}>
              Action {index + 1}
            </MenuItem>
          ))}
        </MenuSurface>
      </MenuRoot>,
    );
    expect(presenter.sheetProps?.topInset).toBeGreaterThanOrEqual(59);
    expect(presenter.sheetProps?.enablePanDownToClose).toBe(true);
    expect(presenter.sheetProps?.enableHandlePanningGesture).toBe(true);
    expect(presenter.sheetProps?.enableContentPanningGesture).toBe(true);
    expect(screen.getByText("Action 30")).toBeTruthy();
    act(() => presenter.dismiss?.());
    expect(screen.queryByText("Action 30")).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText("Open workspace actions"));
    expect(screen.getByText("Action 30")).toBeTruthy();
  });

  it.each([false, true])(
    "keeps the presenter mounted until dismissal completes (sheet=%s)",
    (sheet) => {
      const onSelect = vi.fn();
      const screen = render(<Menu onSelect={onSelect} sheet={sheet} />);
      fireEvent.click(screen.getByText("Choose image"));
      expect(presenter.mounted).toBe(true);
      expect(presenter.visible).toBe(false);
      expect(onSelect).not.toHaveBeenCalled();
      act(() => presenter.dismiss?.());
      expect(onSelect).toHaveBeenCalledTimes(1);
    },
  );

  it.each([false, true])("cancels an inactive owner's action (sheet=%s)", (sheet) => {
    const onSelect = vi.fn();
    const screen = render(<Menu onSelect={onSelect} sheet={sheet} />);
    fireEvent.click(screen.getByText("Choose image"));
    screen.rerender(<Menu active={false} onSelect={onSelect} sheet={sheet} />);
    expect(presenter.mounted).toBe(true);
    expect(presenter.visible).toBe(false);
    act(() => presenter.dismiss?.());
    expect(onSelect).not.toHaveBeenCalled();
  });
});
