// Modified by Amble Contributors. See app/MODIFICATIONS.md.
/**
 * @vitest-environment jsdom
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { Platform } from "react-native";
import React from "react";
import { RetainedPanelActivity } from "@/components/retained-panel";
import { useMenuState } from "./menu-context";

/**
 * `Platform.OS` is a plain property on the react-native-web double, so the iOS branch is
 * reachable by writing to it. Native presenter completion is delivered explicitly below.
 */
const originalPlatform = Platform.OS;

function setPlatform(os: string) {
  Object.assign(Platform, { OS: os });
}

beforeEach(() => vi.useFakeTimers());

afterEach(() => {
  vi.useRealTimers();
  setPlatform(originalPlatform);
});

describe("useMenuState selectItem on iOS", () => {
  beforeEach(() => setPlatform("ios"));

  it("waits for native dismissal regardless of elapsed time, then runs only once", () => {
    const onSelect = vi.fn();
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));

    act(() => result.current.selectItem(onSelect, true));
    expect(result.current.open).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(10_000));
    expect(onSelect).not.toHaveBeenCalled();
    act(() => result.current.onSurfaceDismiss());
    act(() => result.current.onSurfaceDismiss());
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("ignores duplicate selections while dismissal is pending", () => {
    const first = vi.fn();
    const duplicate = vi.fn();
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));
    act(() => {
      result.current.selectItem(first, true);
      result.current.selectItem(duplicate, true);
    });
    act(() => result.current.onSurfaceDismiss());
    expect(first).toHaveBeenCalledTimes(1);
    expect(duplicate).not.toHaveBeenCalled();
  });

  it("cancels an action when its retained owner becomes inactive", () => {
    const onSelect = vi.fn();
    let active = true;
    const { result, rerender } = renderHook(() => useMenuState({ defaultOpen: true }), {
      wrapper: ({ children }) => (
        <RetainedPanelActivity active={active}>{children}</RetainedPanelActivity>
      ),
    });
    act(() => result.current.selectItem(onSelect, true));
    active = false;
    rerender();
    act(() => result.current.onSurfaceDismiss());
    active = true;
    rerender();
    expect(result.current.open).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("cancels an action when its owner unmounts", () => {
    const onSelect = vi.fn();
    const { result, unmount } = renderHook(() => useMenuState({ defaultOpen: true }));
    act(() => result.current.selectItem(onSelect, true));
    const dismiss = result.current.onSurfaceDismiss;
    unmount();
    act(dismiss);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("cancels the old action when reopened and waits for the old presenter to finish", () => {
    const onSelect = vi.fn();
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));
    act(() => result.current.selectItem(onSelect, true));
    act(() => result.current.setOpen(true));
    expect(result.current.open).toBe(false);
    act(() => result.current.onSurfaceDismiss());
    expect(result.current.open).toBe(true);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("leaves the menu open for an item that does not close it", () => {
    const onSelect = vi.fn();
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));

    act(() => result.current.selectItem(onSelect, false));
    expect(result.current.open).toBe(true);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

it("uses inline pages for a narrow desktop pane without changing the native sheet mode", () => {
  const { result } = renderHook(() => useMenuState({ inlinePages: true }));
  expect(result.current.presentation).toBe("inline");
});

describe("useMenuState selectItem elsewhere", () => {
  beforeEach(() => setPlatform("android"));

  it("runs a closing item's action immediately", () => {
    const onSelect = vi.fn();
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));

    act(() => result.current.selectItem(onSelect, true));
    expect(result.current.open).toBe(false);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
});

describe("useMenuState pages", () => {
  it("pops the open page on Back and leaves Back at the root to the surface", () => {
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));
    act(() => result.current.openSub({ id: "row", depth: 0 }));

    let handled = false;
    act(() => {
      handled = result.current.goBack();
    });
    expect(handled).toBe(true);
    expect(result.current.path).toEqual([]);

    act(() => {
      handled = result.current.goBack();
    });
    expect(handled).toBe(false);
    expect(result.current.open).toBe(true);
  });

  it("falls back to the list when the open page's definition goes away", () => {
    const { result } = renderHook(() => useMenuState({ defaultOpen: true }));
    act(() => result.current.openSub({ id: "row", depth: 0 }));

    const keepNoPage = () => false;
    act(() => result.current.prunePages(keepNoPage));

    expect(result.current.path).toEqual([]);
    let handled = true;
    act(() => {
      handled = result.current.goBack();
    });
    expect(handled).toBe(false);
  });
});
